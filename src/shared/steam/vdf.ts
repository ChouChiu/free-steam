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

function isHexCharCode(c: number): boolean {
  return (c >= 48 && c <= 57) || (c >= 65 && c <= 70) || (c >= 97 && c <= 102);
}

function isHex64Range(source: string, start: number, end: number): boolean {
  let s = start;
  let e = end;
  while (s < e && source.charCodeAt(s) <= 32) s++;
  while (e > s && source.charCodeAt(e - 1) <= 32) e--;
  if (e - s !== 64) return false;
  for (let i = s; i < e; i++) {
    if (!isHexCharCode(source.charCodeAt(i))) return false;
  }
  return true;
}

function normalizeHex64Range(
  source: string,
  start: number,
  end: number,
): string | null {
  let s = start;
  let e = end;
  while (s < e && source.charCodeAt(s) <= 32) s++;
  while (e > s && source.charCodeAt(e - 1) <= 32) e--;
  if (e - s !== 64) return null;
  let hasUpper = false;
  for (let i = s; i < e; i++) {
    const c = source.charCodeAt(i);
    if (c >= 65 && c <= 70) {
      hasUpper = true;
    } else if (!((c >= 48 && c <= 57) || (c >= 97 && c <= 102))) {
      return null;
    }
  }
  const sliced = s === 0 && e === source.length ? source : source.slice(s, e);
  return hasUpper ? sliced.toLowerCase() : sliced;
}

export const isValidHexKey = (value: string) =>
  isHex64Range(value, 0, value.length);

function parseDigitsRange(source: string, start: number, end: number): number {
  if (start >= end) return -1;
  let value = 0;
  for (let i = start; i < end; i++) {
    const c = source.charCodeAt(i);
    if (c < 48 || c > 57) return -1;
    value = value * 10 + (c - 48);
  }
  return value;
}

function equalsAsciiIgnoreCase(
  source: string,
  start: number,
  end: number,
  lowerTarget: string,
): boolean {
  const len = lowerTarget.length;
  if (end - start !== len) return false;
  for (let i = 0; i < len; i++) {
    let c = source.charCodeAt(start + i);
    if (c >= 65 && c <= 90) c |= 32;
    if (c !== lowerTarget.charCodeAt(i)) return false;
  }
  return true;
}

function decodeEscapedQuoted(
  source: string,
  start: number,
): { text: string; end: number } {
  const len = source.length;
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
  return { text: out, end: j };
}

// Token kind codes: 0 = string, 1 = '{', 2 = '}'
const TOK_STRING = 0;
const TOK_OPEN = 1;
const TOK_CLOSE = 2;

function scanVdfTokens(
  source: string,
  onToken: (
    kind: number,
    start: number,
    end: number,
    escaped: string | null,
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
      onToken(TOK_OPEN, i, i + 1, null);
      i++;
      continue;
    }
    if (ch === 125) {
      onToken(TOK_CLOSE, i, i + 1, null);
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
        onToken(TOK_STRING, start, end, null);
        i = nextQuote === -1 ? len : nextQuote + 1;
        continue;
      }
      const { text, end } = decodeEscapedQuoted(source, start);
      onToken(TOK_STRING, start, end, text);
      i = end < len ? end + 1 : len;
      continue;
    }
    const start = i;
    i++;
    while (i < len) {
      const c = source.charCodeAt(i);
      if (c <= 32 || c === 123 || c === 125) break;
      i++;
    }
    onToken(TOK_STRING, start, i, null);
  }
}

export function readDepotKeys(vdfText: string): Map<number, string> {
  const keys = new Map<number, string>();
  const sectionDepotIds: number[] = [];
  let hasPendingKey = false;
  let pendingIsDecryptionKey = false;
  let pendingDepotId = -1;

  scanVdfTokens(vdfText, (kind, start, end, escaped) => {
    if (kind === TOK_STRING) {
      if (hasPendingKey) {
        if (pendingIsDecryptionKey) {
          const parentDepotId = sectionDepotIds[sectionDepotIds.length - 1];
          if (parentDepotId >= 0) {
            const hex =
              escaped !== null
                ? normalizeHex64Range(escaped, 0, escaped.length)
                : normalizeHex64Range(vdfText, start, end);
            if (hex !== null) keys.set(parentDepotId, hex);
          }
        }
        hasPendingKey = false;
        pendingIsDecryptionKey = false;
        pendingDepotId = -1;
      } else {
        hasPendingKey = true;
        if (escaped !== null) {
          pendingIsDecryptionKey = equalsAsciiIgnoreCase(
            escaped,
            0,
            escaped.length,
            "decryptionkey",
          );
          pendingDepotId = parseDigitsRange(escaped, 0, escaped.length);
        } else {
          pendingIsDecryptionKey =
            end - start === 13 &&
            equalsAsciiIgnoreCase(vdfText, start, end, "decryptionkey");
          pendingDepotId = pendingIsDecryptionKey
            ? -1
            : parseDigitsRange(vdfText, start, end);
        }
      }
    } else if (kind === TOK_OPEN) {
      sectionDepotIds.push(hasPendingKey ? pendingDepotId : -1);
      hasPendingKey = false;
      pendingIsDecryptionKey = false;
      pendingDepotId = -1;
    } else {
      hasPendingKey = false;
      pendingIsDecryptionKey = false;
      pendingDepotId = -1;
      sectionDepotIds.pop();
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
