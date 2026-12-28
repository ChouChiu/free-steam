import fs from "node:fs/promises";
import zlib from "node:zlib";

const PAK_V5_HEADER_BYTES = 12;
const ENTRY_BYTES = 6;
const ALIAS_BYTES = 4;

const isChromiumBrotli = (buf) =>
  buf.byteLength > 8 && buf[0] === 0x1e && buf[1] === 0x9b;
const isGzip = (buf) =>
  buf.byteLength > 2 && buf[0] === 0x1f && buf[1] === 0x8b;
const isFlac = (buf) =>
  buf.byteLength >= 4 &&
  buf[0] === 0x66 &&
  buf[1] === 0x4c &&
  buf[2] === 0x61 &&
  buf[3] === 0x43;

const DEVTOOLS_CONTENT_RE =
  /InspectorBackend|DevToolsAPI|front_end\/|@license[^\n]*CodeMirror|third_party\/codemirror|third_party\/acorn|Lighthouse|entrypoints\/inspector|\.\.\/\.\.\/core\/common\/common\.js|\.\.\/\.\.\/core\/i18n\/i18n\.js|\.\.\/\.\.\/ui\/legacy\/|"\s*domains\s*"\s*:\s*\[\s*\{\s*"\s*domain\s*"|devtools_app|inspector\.html|devtools_compatibility/i;

const CORE_KEEP_RE =
  /default style sheet used to render HTML|html\.css|quirks\.css|svg\.css|mathml\.css|fullscreen\.css|<!doctype html>/i;

export function classifyPakPayload(payload) {
  if (!payload.byteLength) return "keep";
  if (isFlac(payload)) return "flac";

  let decoded = null;
  if (isChromiumBrotli(payload)) {
    try {
      decoded = zlib.brotliDecompressSync(payload.subarray(8)).toString("utf8");
    } catch {
      return "keep";
    }
  } else if (isGzip(payload)) {
    try {
      decoded = zlib.gunzipSync(payload).toString("utf8");
    } catch {
      return "keep";
    }
  } else {
    return "keep";
  }

  const head = decoded.slice(0, 6144);
  if (CORE_KEEP_RE.test(head)) return "keep";
  if (DEVTOOLS_CONTENT_RE.test(head)) return "devtools";
  return "keep";
}

export function prunePakBuffer(input) {
  if (input.byteLength < PAK_V5_HEADER_BYTES) {
    throw new Error("Invalid PAK buffer: too small");
  }
  const version = input.readUInt32LE(0);
  if (version !== 5) {
    throw new Error(`Unsupported PAK version: ${version}`);
  }
  const encoding = input.readUInt8(4);
  if (encoding > 2) throw new Error(`Unsupported PAK encoding: ${encoding}`);
  const resourceCount = input.readUInt16LE(8);
  const aliasCount = input.readUInt16LE(10);

  const tableEnd =
    PAK_V5_HEADER_BYTES +
    (resourceCount + 1) * ENTRY_BYTES +
    aliasCount * ALIAS_BYTES;
  if (tableEnd > input.byteLength) {
    throw new Error("Invalid PAK buffer: header table out of bounds");
  }

  const entries = new Array(resourceCount);
  let cursor = PAK_V5_HEADER_BYTES;
  let flacStripped = 0;
  let devtoolsStripped = 0;
  let bytesSaved = 0;

  for (let i = 0; i < resourceCount; i++) {
    const id = input.readUInt16LE(cursor);
    const start = input.readUInt32LE(cursor + 2);
    const end = input.readUInt32LE(cursor + ENTRY_BYTES + 2);
    cursor += ENTRY_BYTES;

    if (start < tableEnd || end < start || end > input.byteLength) {
      throw new Error(`Invalid PAK entry bounds for resource ${id}`);
    }
    const raw = input.subarray(start, end);
    const kind = classifyPakPayload(raw);
    if (kind === "flac") {
      flacStripped++;
      bytesSaved += raw.byteLength;
      entries[i] = { id, data: Buffer.alloc(0) };
    } else if (kind === "devtools") {
      devtoolsStripped++;
      bytesSaved += raw.byteLength;
      entries[i] = { id, data: Buffer.alloc(0) };
    } else {
      entries[i] = { id, data: raw };
    }
  }

  const sentinelId = input.readUInt16LE(cursor);
  const aliasesSlice = input.subarray(
    cursor + ENTRY_BYTES,
    cursor + ENTRY_BYTES + aliasCount * ALIAS_BYTES,
  );
  for (let index = 0; index < aliasCount; index++) {
    if (aliasesSlice.readUInt16LE(index * ALIAS_BYTES + 2) >= resourceCount) {
      throw new Error("Invalid PAK alias target");
    }
  }

  let payloadTotal = 0;
  for (let i = 0; i < entries.length; i++) {
    payloadTotal += entries[i].data.byteLength;
  }

  const out = Buffer.allocUnsafe(tableEnd + payloadTotal);
  out.writeUInt32LE(5, 0);
  out.writeUInt8(encoding, 4);
  out.writeUInt8(0, 5);
  out.writeUInt8(0, 6);
  out.writeUInt8(0, 7);
  out.writeUInt16LE(resourceCount, 8);
  out.writeUInt16LE(aliasCount, 10);

  let tableOff = PAK_V5_HEADER_BYTES;
  let dataOff = tableEnd;
  for (let i = 0; i < entries.length; i++) {
    const { id, data } = entries[i];
    out.writeUInt16LE(id, tableOff);
    out.writeUInt32LE(dataOff, tableOff + 2);
    tableOff += ENTRY_BYTES;
    if (data.byteLength > 0) {
      data.copy(out, dataOff);
      dataOff += data.byteLength;
    }
  }
  out.writeUInt16LE(sentinelId, tableOff);
  out.writeUInt32LE(dataOff, tableOff + 2);
  tableOff += ENTRY_BYTES;
  aliasesSlice.copy(out, tableOff);

  return {
    buffer: out,
    originalBytes: input.byteLength,
    outputBytes: out.byteLength,
    bytesSaved,
    flacStripped,
    devtoolsStripped,
  };
}

export async function pruneResourcesPakFile(pakPath) {
  let raw;
  try {
    raw = await fs.readFile(pakPath);
  } catch {
    return null;
  }
  if (raw.byteLength >= 4 && raw.readUInt32LE(0) !== 5) {
    console.warn(
      `[afterPack] Preserving unsupported PAK version: ${raw.readUInt32LE(0)}`,
    );
    return null;
  }
  const result = prunePakBuffer(raw);
  if (result.bytesSaved > 0) {
    await fs.writeFile(pakPath, result.buffer);
  }
  return result;
}
