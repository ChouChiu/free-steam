import fsp from "node:fs/promises";
import path from "node:path";
import { AppError } from "../main/error.ts";
import { writeFileAtomicAsync } from "../main/fs.ts";
import {
  equalsAsciiIgnoreCase,
  isValidHexKey,
  normalizeHex64Range,
  parseDigitsRange,
  readDepotKeys,
  scanVdfTokens,
  TOK_OPEN,
  TOK_STRING,
} from "./vdfScanner.ts";

export { isValidHexKey, readDepotKeys };

const DEPOTS_SECTION_PATH = [
  "installconfigstore",
  "software",
  "valve",
  "steam",
  "depots",
];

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
  updates: Iterable<[number, string]>,
): string {
  const deduped = new Map<number, string>();
  for (const [depotId, key] of updates) {
    if (!deduped.has(depotId)) {
      const normalized = normalizeHex64Range(key, 0, key.length);
      if (normalized !== null) deduped.set(depotId, normalized);
    }
  }
  if (!deduped.size) return vdfText;
  const sortedUpdates = [...deduped.entries()].sort((a, b) => a[0] - b[0]);

  const firstNl = vdfText.indexOf("\n");
  const newline =
    firstNl > 0 && vdfText.charCodeAt(firstNl - 1) === 13 ? "\r\n" : "\n";

  let depth = 0;
  let matchedPathDepth = 0;
  let activeTargetDepotId = -1;
  let hasPendingKey = false;
  let pendingStart = 0;
  let pendingEnd = 0;
  let pendingEscaped: string | null = null;
  let steamClosePos: number | null = null;
  let depotsClosePos: number | null = null;

  const existingDepots = new Map<
    number,
    { closePos: number; keySpan: [number, number] | null }
  >();
  let activeKeySpan: [number, number] | null = null;

  scanVdfTokens(vdfText, (kind, start, end, escaped) => {
    if (kind === TOK_STRING) {
      if (hasPendingKey) {
        if (
          activeTargetDepotId >= 0 &&
          depth === 6 &&
          (pendingEscaped !== null
            ? equalsAsciiIgnoreCase(
                pendingEscaped,
                0,
                pendingEscaped.length,
                "decryptionkey",
              )
            : pendingEnd - pendingStart === 13 &&
              equalsAsciiIgnoreCase(
                vdfText,
                pendingStart,
                pendingEnd,
                "decryptionkey",
              ))
        ) {
          activeKeySpan = [start, end];
        }
        hasPendingKey = false;
        pendingEscaped = null;
      } else {
        hasPendingKey = true;
        pendingStart = start;
        pendingEnd = end;
        pendingEscaped = escaped;
      }
    } else if (kind === TOK_OPEN) {
      if (
        hasPendingKey &&
        matchedPathDepth === depth &&
        matchedPathDepth < DEPOTS_SECTION_PATH.length
      ) {
        const expected = DEPOTS_SECTION_PATH[matchedPathDepth];
        const matched =
          pendingEscaped !== null
            ? equalsAsciiIgnoreCase(
                pendingEscaped,
                0,
                pendingEscaped.length,
                expected,
              )
            : equalsAsciiIgnoreCase(
                vdfText,
                pendingStart,
                pendingEnd,
                expected,
              );
        if (matched) matchedPathDepth++;
      } else if (hasPendingKey && matchedPathDepth === 5 && depth === 5) {
        const depotId =
          pendingEscaped !== null
            ? parseDigitsRange(pendingEscaped, 0, pendingEscaped.length)
            : parseDigitsRange(vdfText, pendingStart, pendingEnd);
        if (depotId >= 0 && deduped.has(depotId)) {
          activeTargetDepotId = depotId;
          activeKeySpan = null;
        }
      }
      depth++;
      hasPendingKey = false;
      pendingEscaped = null;
    } else {
      hasPendingKey = false;
      pendingEscaped = null;
      if (depth === 0) return;
      depth--;
      if (matchedPathDepth === 5 && depth === 5) {
        if (activeTargetDepotId >= 0) {
          existingDepots.set(activeTargetDepotId, {
            closePos: start,
            keySpan: activeKeySpan,
          });
          activeTargetDepotId = -1;
          activeKeySpan = null;
        }
      } else if (matchedPathDepth === 5 && depth === 4) {
        depotsClosePos = start;
      } else if (matchedPathDepth === 4 && depth === 3) {
        steamClosePos = start;
      }
      if (matchedPathDepth > depth) matchedPathDepth = depth;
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
