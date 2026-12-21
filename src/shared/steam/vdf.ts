import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { AppError } from "../main/error.ts";
import { writeFileAtomic, writeFileAtomicAsync } from "../main/fs.ts";

type TokenKind = "str" | "lbrace" | "rbrace";

interface SpanToken {
  kind: TokenKind;
  value: string;
  start: number;
  end: number;
}

interface DepotSectionInfo {
  openIdx: number;
  closeIdx: number;
  keyValueSpan: [number, number] | null;
}

interface TextEdit {
  start: number;
  end: number;
  replacement: string;
}

const DEPOTS_PATH = [
  "installconfigstore",
  "software",
  "valve",
  "steam",
  "depots",
] as const;

const DIGITS_RE = /^\d+$/;

function isHexCharCode(code: number): boolean {
  return (
    (code >= 48 && code <= 57) ||
    (code >= 97 && code <= 102) ||
    (code >= 65 && code <= 70)
  );
}

/**
 * Zero-regex ASCII 64-hex key check with index-based whitespace trimming.
 */
export function isValidHexKey(s: string): boolean {
  let start = 0;
  let end = s.length;
  while (start < end && isAsciiWhitespace(s.charCodeAt(start))) start += 1;
  while (end > start && isAsciiWhitespace(s.charCodeAt(end - 1))) end -= 1;
  if (end - start !== 64) return false;
  for (let i = start; i < end; i++) {
    if (!isHexCharCode(s.charCodeAt(i))) return false;
  }
  return true;
}

function isAsciiWhitespace(code: number): boolean {
  return (
    code === 32 ||
    code === 9 ||
    code === 10 ||
    code === 13 ||
    code === 11 ||
    code === 12
  );
}

/**
 * Fast-path streaming scanner invoking `onToken` with zero SpanToken array allocations.
 */
function scanTokens(
  input: string,
  onToken: (kind: TokenKind, value: string, start: number, end: number) => void,
): void {
  let i = 0;
  const len = input.length;

  while (i < len) {
    const code = input.charCodeAt(i);
    if (isAsciiWhitespace(code)) {
      i += 1;
      continue;
    }
    if (code === 47 && i + 1 < len && input.charCodeAt(i + 1) === 47) {
      const nl = input.indexOf("\n", i + 2);
      i = nl === -1 ? len : nl + 1;
      continue;
    }
    if (code === 123) {
      onToken("lbrace", "{", i, i + 1);
      i += 1;
      continue;
    }
    if (code === 125) {
      onToken("rbrace", "}", i, i + 1);
      i += 1;
      continue;
    }
    if (code === 34) {
      const start = i + 1;
      const nextQuote = input.indexOf('"', start);
      // Slice first (bounded to token length) so we never scan the rest of a multi-MB file for '\'
      if (nextQuote !== -1) {
        const raw = input.slice(start, nextQuote);
        if (!raw.includes("\\")) {
          onToken("str", raw, start, nextQuote);
          i = nextQuote + 1;
          continue;
        }
      }
      // Slow path: contains escape sequence or unterminated quote
      i = start;
      let s = "";
      while (i < len && input.charCodeAt(i) !== 34) {
        if (input.charCodeAt(i) === 92 && i + 1 < len) {
          i += 1;
        }
        s += input[i];
        i += 1;
      }
      const end = i;
      if (i < len) i += 1;
      onToken("str", s, start, end);
      continue;
    }
    const start = i;
    while (
      i < len &&
      !isAsciiWhitespace(input.charCodeAt(i)) &&
      input.charCodeAt(i) !== 123 &&
      input.charCodeAt(i) !== 125
    ) {
      i += 1;
    }
    if (i > start) {
      onToken("str", input.slice(start, i), start, i);
    }
  }
}

export function readDepotKeys(content: string): Map<number, string> {
  const keys = new Map<number, string>();
  const stack: string[] = [];
  let lastKey: string | null = null;

  scanTokens(content, (kind, value) => {
    if (kind === "str") {
      if (lastKey !== null) {
        if (
          lastKey.length === 13 &&
          lastKey.toLowerCase() === "decryptionkey"
        ) {
          const parent = stack[stack.length - 1];
          if (parent && DIGITS_RE.test(parent) && isValidHexKey(value)) {
            keys.set(Number(parent), value.toLowerCase());
          }
        }
        lastKey = null;
      } else {
        lastKey = value;
      }
    } else if (kind === "lbrace") {
      stack.push(lastKey ?? "");
      lastKey = null;
    } else {
      lastKey = null;
      stack.pop();
    }
  });

  return keys;
}

function lineStart(input: string, pos: number): number {
  const idx = input.lastIndexOf("\n", Math.max(0, pos - 1));
  return idx === -1 ? 0 : idx + 1;
}

function detectLineIndent(input: string, pos: number): string {
  const start = lineStart(input, pos);
  let end = start;
  while (end < pos && (input[end] === " " || input[end] === "\t")) {
    end += 1;
  }
  return input.slice(start, end);
}

/**
 * O(N + K) single-join text patch application.
 */
function applyEdits(input: string, edits: TextEdit[]): string {
  if (edits.length === 0) return input;
  edits.sort((a, b) => a.start - b.start || a.end - b.end);
  const parts: string[] = [];
  let cursor = 0;
  for (const edit of edits) {
    if (edit.start > cursor) {
      parts.push(input.slice(cursor, edit.start));
    }
    parts.push(edit.replacement);
    cursor = edit.end;
  }
  if (cursor < input.length) {
    parts.push(input.slice(cursor));
  }
  return parts.join("");
}

/**
 * Single-pass O(N + M) index with integer prefix-depth tracking (zero slice allocations in loop).
 */
function indexDepotStructure(content: string): {
  steamSpan: [number, number] | null;
  depotsSpan: [number, number] | null;
  existingDepots: Map<number, DepotSectionInfo>;
} {
  const stack: string[] = [];
  const openPositions: number[] = [];
  let matchedDepth = 0;
  let lastKey: string | null = null;
  let steamSpan: [number, number] | null = null;
  let depotsSpan: [number, number] | null = null;
  const existingDepots = new Map<number, DepotSectionInfo>();
  const currentKeyValueSpans = new Map<number, [number, number]>();

  scanTokens(content, (kind, value, start, end) => {
    if (kind === "str") {
      if (lastKey !== null) {
        if (
          matchedDepth === DEPOTS_PATH.length &&
          stack.length === DEPOTS_PATH.length + 1 &&
          lastKey.length === 13 &&
          lastKey.toLowerCase() === "decryptionkey"
        ) {
          const parent = stack[stack.length - 1];
          if (DIGITS_RE.test(parent)) {
            currentKeyValueSpans.set(Number(parent), [start, end]);
          }
        }
        lastKey = null;
      } else {
        lastKey = value;
      }
    } else if (kind === "lbrace") {
      const keyLower = (lastKey ?? "").toLowerCase();
      if (
        matchedDepth === stack.length &&
        matchedDepth < DEPOTS_PATH.length &&
        keyLower === DEPOTS_PATH[matchedDepth]
      ) {
        matchedDepth += 1;
      }
      stack.push(keyLower);
      openPositions.push(start);
      lastKey = null;
    } else {
      lastKey = null;
      const name = stack.pop();
      const openPos = openPositions.pop();
      if (name === undefined || openPos === undefined) return;

      const poppedIndex = stack.length;
      if (
        matchedDepth === DEPOTS_PATH.length &&
        poppedIndex === DEPOTS_PATH.length &&
        DIGITS_RE.test(name)
      ) {
        const depotId = Number(name);
        existingDepots.set(depotId, {
          openIdx: openPos,
          closeIdx: start,
          keyValueSpan: currentKeyValueSpans.get(depotId) ?? null,
        });
        currentKeyValueSpans.delete(depotId);
      } else if (
        matchedDepth === DEPOTS_PATH.length &&
        poppedIndex === DEPOTS_PATH.length - 1 &&
        name === "depots"
      ) {
        depotsSpan = [openPos, start];
      } else if (
        matchedDepth === DEPOTS_PATH.length - 1 &&
        poppedIndex === DEPOTS_PATH.length - 2 &&
        name === "steam"
      ) {
        steamSpan = [openPos, start];
      }

      if (matchedDepth > poppedIndex) {
        matchedDepth = poppedIndex;
      }
    }
  });

  return { steamSpan, depotsSpan, existingDepots };
}

export function mergeDepotKeys(
  content: string,
  updates: Array<[number, string]>,
): string {
  if (updates.length === 0) return content;

  const dedup = new Map<number, string>();
  for (const [id, key] of updates) {
    if (isValidHexKey(key) && !dedup.has(id)) {
      dedup.set(id, key.toLowerCase());
    }
  }
  const cleanUpdates = Array.from(dedup.entries()).sort((a, b) => a[0] - b[0]);
  if (cleanUpdates.length === 0) return content;

  const newline = content.includes("\r\n") ? "\r\n" : "\n";
  const { steamSpan, depotsSpan, existingDepots } =
    indexDepotStructure(content);

  if (!depotsSpan) {
    if (steamSpan) {
      const steamClose = steamSpan[1];
      const indent = detectLineIndent(content, steamClose);
      const innerIndent = `${indent}\t`;
      const entryIndent = `${innerIndent}\t`;
      const kvIndent = `${entryIndent}\t`;
      const blockParts: string[] = [
        `${innerIndent}"depots"${newline}${innerIndent}{${newline}`,
      ];
      for (const [depotId, key] of cleanUpdates) {
        blockParts.push(
          `${entryIndent}"${depotId}"${newline}${entryIndent}{${newline}${kvIndent}"DecryptionKey"\t\t"${key}"${newline}${entryIndent}}${newline}`,
        );
      }
      blockParts.push(`${innerIndent}}${newline}`);
      const pos = lineStart(content, steamClose);
      return `${content.slice(0, pos)}${blockParts.join("")}${content.slice(pos)}`;
    }

    if (!content.trim()) {
      const parts: string[] = [
        `"InstallConfigStore"${newline}{${newline}\t"Software"${newline}\t{${newline}\t\t"Valve"${newline}\t\t{${newline}\t\t\t"Steam"${newline}\t\t\t{${newline}\t\t\t\t"depots"${newline}\t\t\t\t{${newline}`,
      ];
      for (const [depotId, key] of cleanUpdates) {
        parts.push(
          `\t\t\t\t\t"${depotId}"${newline}\t\t\t\t\t{${newline}\t\t\t\t\t\t"DecryptionKey"\t\t"${key}"${newline}\t\t\t\t\t}${newline}`,
        );
      }
      parts.push(
        `\t\t\t\t}${newline}\t\t\t}${newline}\t\t}${newline}\t}${newline}}${newline}`,
      );
      return parts.join("");
    }

    throw AppError.backend(
      "Could not locate InstallConfigStore/Software/Valve/Steam section in config.vdf",
    );
  }

  const edits: TextEdit[] = [];
  const toInsert: Array<[number, string]> = [];

  for (const [depotId, key] of cleanUpdates) {
    const info = existingDepots.get(depotId);
    if (info) {
      if (info.keyValueSpan) {
        edits.push({
          start: info.keyValueSpan[0],
          end: info.keyValueSpan[1],
          replacement: key,
        });
      } else {
        const indent = detectLineIndent(content, info.closeIdx);
        const kvIndent = `${indent}\t`;
        const pos = lineStart(content, info.closeIdx);
        edits.push({
          start: pos,
          end: pos,
          replacement: `${kvIndent}"DecryptionKey"\t\t"${key}"${newline}`,
        });
      }
    } else {
      toInsert.push([depotId, key]);
    }
  }

  if (toInsert.length > 0) {
    const depotsClose = depotsSpan[1];
    const indent = detectLineIndent(content, depotsClose);
    const entryIndent = `${indent}\t`;
    const kvIndent = `${entryIndent}\t`;
    const blockParts: string[] = [];
    for (const [depotId, key] of toInsert) {
      blockParts.push(
        `${entryIndent}"${depotId}"${newline}${entryIndent}{${newline}${kvIndent}"DecryptionKey"\t\t"${key}"${newline}${entryIndent}}${newline}`,
      );
    }
    const pos = lineStart(content, depotsClose);
    edits.push({ start: pos, end: pos, replacement: blockParts.join("") });
  }

  return applyEdits(content, edits);
}

export function writeDepotKeysAtomic(
  filePath: string,
  updates: Array<[number, string]>,
): void {
  if (updates.length === 0) return;

  const parent = path.dirname(filePath);
  if (parent && parent !== ".") {
    fs.mkdirSync(parent, { recursive: true });
  }

  let original = "";
  if (fs.existsSync(filePath)) {
    original = fs.readFileSync(filePath, "utf8");
    const backupPath = path.join(parent, `${path.basename(filePath)}.fs.bak`);
    if (!fs.existsSync(backupPath)) {
      fs.writeFileSync(backupPath, original, "utf8");
    }
  }

  const merged = mergeDepotKeys(original, updates);
  writeFileAtomic(filePath, merged);
}

export async function writeDepotKeysAtomicAsync(
  filePath: string,
  updates: Array<[number, string]>,
): Promise<void> {
  if (updates.length === 0) return;

  const parent = path.dirname(filePath);
  if (parent && parent !== ".") {
    await fsp.mkdir(parent, { recursive: true });
  }

  let original = "";
  try {
    original = await fsp.readFile(filePath, "utf8");
    const backupPath = path.join(parent, `${path.basename(filePath)}.fs.bak`);
    try {
      await fsp.access(backupPath);
    } catch {
      await fsp.writeFile(backupPath, original, "utf8");
    }
  } catch {
    // File does not exist yet
  }

  const merged = mergeDepotKeys(original, updates);
  await writeFileAtomicAsync(filePath, merged, { ensureDir: false });
}

// Re-export type if needed nowhere else; keep internal clean
export type { SpanToken };
