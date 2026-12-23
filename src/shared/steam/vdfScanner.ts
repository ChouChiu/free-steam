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

export function normalizeHex64Range(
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

export function parseDigitsRange(
  source: string,
  start: number,
  end: number,
): number {
  if (start >= end) return -1;
  let value = 0;
  for (let i = start; i < end; i++) {
    const c = source.charCodeAt(i);
    if (c < 48 || c > 57) return -1;
    value = value * 10 + (c - 48);
  }
  return value;
}

export function equalsAsciiIgnoreCase(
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
export const TOK_STRING = 0;
export const TOK_OPEN = 1;
export const TOK_CLOSE = 2;

export function scanVdfTokens(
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
