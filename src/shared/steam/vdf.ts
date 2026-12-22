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
const VDF_TOKEN_RE = /\/\/[^\n]*|\{|\}|"((?:\\[\s\S]|[^"\\])*)"?|[^\s{}]+/g;

export const isValidHexKey = (value: string) =>
  /^[0-9a-f]{64}$/i.test(value.trim());

type VdfTokenKind = "string" | "{" | "}";

function scanVdfTokens(
  source: string,
  onToken: (
    kind: VdfTokenKind,
    value: string,
    start: number,
    end: number,
  ) => void,
): void {
  VDF_TOKEN_RE.lastIndex = 0;
  for (
    let match = VDF_TOKEN_RE.exec(source);
    match;
    match = VDF_TOKEN_RE.exec(source)
  ) {
    const raw = match[0];
    if (raw[0] === "/" && raw[1] === "/") continue;
    if (raw === "{" || raw === "}") {
      onToken(raw, raw, match.index, match.index + 1);
    } else if (match[1] !== undefined) {
      const unescaped = match[1].includes("\\")
        ? match[1].replace(/\\([\s\S])/g, "$1")
        : match[1];
      onToken(
        "string",
        unescaped,
        match.index + 1,
        match.index + 1 + match[1].length,
      );
    } else {
      onToken("string", raw, match.index, match.index + raw.length);
    }
  }
}

export function readDepotKeys(vdfText: string): Map<number, string> {
  const keys = new Map<number, string>();
  const sectionStack: string[] = [];
  let pendingKey: string | null = null;

  scanVdfTokens(vdfText, (kind, value) => {
    if (kind === "string") {
      if (pendingKey !== null) {
        const parentSection = sectionStack.at(-1);
        if (
          pendingKey.toLowerCase() === "decryptionkey" &&
          parentSection &&
          /^\d+$/.test(parentSection) &&
          isValidHexKey(value)
        ) {
          keys.set(Number(parentSection), value.trim().toLowerCase());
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

const indentAt = (text: string, pos: number) =>
  text.slice(lineStartAt(text, pos), pos).match(/^[ \t]*/)?.[0] ?? "";

function formatDepotBlocks(
  entries: [number, string][],
  indent: string,
  newline: string,
): string {
  return entries
    .map(
      ([depotId, key]) =>
        `${indent}"${depotId}"${newline}${indent}{${newline}${indent}\t"DecryptionKey"\t\t"${key}"${newline}${indent}}${newline}`,
    )
    .join("");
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
          pendingKey.toLowerCase() === "decryptionkey" &&
          /^\d+$/.test(sectionStack[5])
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
        /^\d+$/.test(closedName)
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
  } catch {}
  await writeFileAtomicAsync(configVdfPath, mergeDepotKeys(original, updates), {
    ensureDir: false,
  });
}
