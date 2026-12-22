import fsp from "node:fs/promises";
import path from "node:path";
import { AppError } from "../main/error.ts";
import { writeFileAtomicAsync } from "../main/fs.ts";

const DEPOTS_SECTION_PATH = [
  "installconfigstore",
  "software",
  "valve",
  "steam",
  "depots",
];
const HEX_64_RE = /^[0-9a-f]{64}$/i;
const DIGITS_RE = /^\d+$/;

export const isValidHexKey = (value: string) => HEX_64_RE.test(value.trim());

type VdfTokenKind = "string" | "{" | "}";

function isDigits(s: string): boolean {
  if (!s.length) return false;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    if (c < 48 || c > 57) return false;
  }
  return true;
}

function scanVdfTokens(
  source: string,
  onToken: (
    kind: VdfTokenKind,
    value: string,
    start: number,
    end: number,
  ) => void,
): void {
  const len = source.length;
  let nextSlash = source.indexOf("\\");
  let i = 0;
  while (i < len) {
    const ch = source.charCodeAt(i);
    if (ch <= 32) {
      i++;
      continue;
    }
    if (ch === 47 && source.charCodeAt(i + 1) === 47) {
      const nl = source.indexOf("\n", i + 2);
      i = nl === -1 ? len : nl + 1;
      continue;
    }
    if (ch === 123) {
      onToken("{", "{", i, i + 1);
      i++;
      continue;
    }
    if (ch === 125) {
      onToken("}", "}", i, i + 1);
      i++;
      continue;
    }
    if (ch === 34) {
      const start = i + 1;
      const nextQuote = source.indexOf('"', start);
      if (nextSlash !== -1 && nextSlash < start) {
        nextSlash = source.indexOf("\\", start);
      }
      if (nextSlash === -1 || (nextQuote !== -1 && nextQuote < nextSlash)) {
        const end = nextQuote === -1 ? len : nextQuote;
        onToken("string", source.slice(start, end), start, end);
        i = nextQuote === -1 ? len : nextQuote + 1;
        continue;
      }
      let out = "";
      let segStart = start;
      let j = start;
      while (j < len) {
        const c = source.charCodeAt(j);
        if (c === 92 && j + 1 < len) {
          out += source.slice(segStart, j);
          out += source[j + 1];
          j += 2;
          segStart = j;
          continue;
        }
        if (c === 34) break;
        j++;
      }
      out += source.slice(segStart, j);
      onToken("string", out, start, j);
      i = j < len ? j + 1 : len;
      continue;
    }
    const start = i;
    i++;
    while (i < len) {
      const c = source.charCodeAt(i);
      if (c <= 32 || c === 123 || c === 125) break;
      i++;
    }
    onToken("string", source.slice(start, i), start, i);
  }
}

export function readDepotKeys(vdfText: string): Map<number, string> {
  const keys = new Map<number, string>();
  const sectionStack: string[] = [];
  let pendingKey: string | null = null;

  scanVdfTokens(vdfText, (kind, value) => {
    if (kind === "string") {
      if (pendingKey !== null) {
        if (
          pendingKey.length === 13 &&
          pendingKey.toLowerCase() === "decryptionkey"
        ) {
          const parentSection = sectionStack[sectionStack.length - 1];
          if (
            parentSection &&
            isDigits(parentSection) &&
            isValidHexKey(value)
          ) {
            keys.set(Number(parentSection), value.trim().toLowerCase());
          }
        }
        pendingKey = null;
      } else {
        pendingKey = value;
      }
    } else if (kind === "{") {
      sectionStack.push(pendingKey ?? "");
      pendingKey = null;
    } else {
      pendingKey = null;
      sectionStack.pop();
    }
  });

  return keys;
}

const lineStartAt = (text: string, pos: number) =>
  text.lastIndexOf("\n", Math.max(0, pos - 1)) + 1;

const indentAt = (text: string, pos: number) => {
  const start = lineStartAt(text, pos);
  let end = start;
  while (end < pos) {
    const c = text.charCodeAt(end);
    if (c !== 32 && c !== 9) break;
    end++;
  }
  return text.slice(start, end);
};

function formatDepotBlocks(
  entries: [number, string][],
  indent: string,
  newline: string,
): string {
  const parts = new Array<string>(entries.length);
  for (let i = 0; i < entries.length; i++) {
    const [depotId, key] = entries[i];
    parts[i] =
      `${indent}"${depotId}"${newline}${indent}{${newline}${indent}\t"DecryptionKey"\t\t"${key}"${newline}${indent}}${newline}`;
  }
  return parts.join("");
}

export function mergeDepotKeys(
  vdfText: string,
  updates: [number, string][],
): string {
  const deduped = new Map<number, string>();
  for (const [depotId, key] of updates) {
    if (isValidHexKey(key) && !deduped.has(depotId)) {
      deduped.set(depotId, key.trim().toLowerCase());
    }
  }
  const sortedUpdates = [...deduped.entries()].sort((a, b) => a[0] - b[0]);
  if (!sortedUpdates.length) return vdfText;

  const newline = vdfText.includes("\r\n") ? "\r\n" : "\n";
  const sectionStack: string[] = [];
  let matchedPathDepth = 0;
  let pendingKey: string | null = null;
  let steamClosePos: number | null = null;
  let depotsClosePos: number | null = null;

  const existingDepots = new Map<
    number,
    { closePos: number; keySpan: [number, number] | null }
  >();
  const pendingKeySpans = new Map<number, [number, number]>();

  scanVdfTokens(vdfText, (kind, value, start, end) => {
    if (kind === "string") {
      if (pendingKey !== null) {
        if (
          matchedPathDepth === 5 &&
          sectionStack.length === 6 &&
          pendingKey.length === 13 &&
          pendingKey.toLowerCase() === "decryptionkey" &&
          DIGITS_RE.test(sectionStack[5])
        ) {
          pendingKeySpans.set(Number(sectionStack[5]), [start, end]);
        }
        pendingKey = null;
      } else {
        pendingKey = value;
      }
    } else if (kind === "{") {
      const sectionName = (pendingKey ?? "").toLowerCase();
      if (
        matchedPathDepth === sectionStack.length &&
        matchedPathDepth < DEPOTS_SECTION_PATH.length &&
        sectionName === DEPOTS_SECTION_PATH[matchedPathDepth]
      ) {
        matchedPathDepth++;
      }
      sectionStack.push(sectionName);
      pendingKey = null;
    } else {
      pendingKey = null;
      const closedName = sectionStack.pop();
      if (closedName === undefined) return;
      const depthAfterPop = sectionStack.length;
      if (
        matchedPathDepth === 5 &&
        depthAfterPop === 5 &&
        isDigits(closedName)
      ) {
        const depotId = Number(closedName);
        existingDepots.set(depotId, {
          closePos: start,
          keySpan: pendingKeySpans.get(depotId) ?? null,
        });
        pendingKeySpans.delete(depotId);
      } else if (
        matchedPathDepth === 5 &&
        depthAfterPop === 4 &&
        closedName === "depots"
      ) {
        depotsClosePos = start;
      } else if (
        matchedPathDepth === 4 &&
        depthAfterPop === 3 &&
        closedName === "steam"
      ) {
        steamClosePos = start;
      }
      if (matchedPathDepth > depthAfterPop) matchedPathDepth = depthAfterPop;
    }
  });

  if (depotsClosePos === null) {
    if (steamClosePos !== null) {
      const depotsIndent = `${indentAt(vdfText, steamClosePos)}\t`;
      const insertPos = lineStartAt(vdfText, steamClosePos);
      return `${vdfText.slice(0, insertPos)}${depotsIndent}"depots"${newline}${depotsIndent}{${newline}${formatDepotBlocks(sortedUpdates, `${depotsIndent}\t`, newline)}${depotsIndent}}${newline}${vdfText.slice(insertPos)}`;
    }
    if (!vdfText.trim()) {
      return `"InstallConfigStore"${newline}{${newline}\t"Software"${newline}\t{${newline}\t\t"Valve"${newline}\t\t{${newline}\t\t\t"Steam"${newline}\t\t\t{${newline}\t\t\t\t"depots"${newline}\t\t\t\t{${newline}${formatDepotBlocks(sortedUpdates, "\t\t\t\t\t", newline)}\t\t\t\t}${newline}\t\t\t}${newline}\t\t}${newline}\t}${newline}}${newline}`;
    }
    throw AppError.backend(
      "Could not locate InstallConfigStore/Software/Valve/Steam section in config.vdf",
    );
  }

  const edits: [number, number, string][] = [];
  const newDepots: [number, string][] = [];

  for (const [depotId, key] of sortedUpdates) {
    const existing = existingDepots.get(depotId);
    if (!existing) {
      newDepots.push([depotId, key]);
    } else if (existing.keySpan) {
      edits.push([existing.keySpan[0], existing.keySpan[1], key]);
    } else {
      const insertPos = lineStartAt(vdfText, existing.closePos);
      const entryIndent = indentAt(vdfText, existing.closePos);
      edits.push([
        insertPos,
        insertPos,
        `${entryIndent}\t"DecryptionKey"\t\t"${key}"${newline}`,
      ]);
    }
  }

  if (newDepots.length) {
    const insertPos = lineStartAt(vdfText, depotsClosePos);
    const blockIndent = `${indentAt(vdfText, depotsClosePos)}\t`;
    edits.push([
      insertPos,
      insertPos,
      formatDepotBlocks(newDepots, blockIndent, newline),
    ]);
  }

  edits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const output: string[] = [];
  let cursor = 0;
  for (const [start, end, replacement] of edits) {
    if (start > cursor) output.push(vdfText.slice(cursor, start));
    output.push(replacement);
    cursor = end;
  }
  if (cursor < vdfText.length) output.push(vdfText.slice(cursor));
  return output.join("");
}

export async function writeDepotKeysAtomicAsync(
  configVdfPath: string,
  updates: [number, string][],
): Promise<void> {
  if (!updates.length) return;
  const parentDir = path.dirname(configVdfPath);
  if (parentDir && parentDir !== ".") {
    await fsp.mkdir(parentDir, { recursive: true });
  }
  let original = "";
  try {
    original = await fsp.readFile(configVdfPath, "utf8");
    const backupPath = path.join(
      parentDir,
      `${path.basename(configVdfPath)}.fs.bak`,
    );
    await fsp
      .access(backupPath)
      .catch(() => fsp.writeFile(backupPath, original, "utf8"));
  } catch {
    original = "";
  }
  await writeFileAtomicAsync(configVdfPath, mergeDepotKeys(original, updates), {
    ensureDir: false,
  });
}
