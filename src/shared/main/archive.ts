import { promisify } from "node:util";
import zlib from "node:zlib";

const inflateRawAsync = promisify(zlib.inflateRaw);
const deflateRawAsync = promisify(zlib.deflateRaw);
const utf8Decoder = new TextDecoder("utf-8", { fatal: false });
const utf8Encoder = new TextEncoder();

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_EOCD = 0x06054b50;
const METHOD_STORE = 0;
const METHOD_DEFLATE = 8;
const SYNC_ZLIB_THRESHOLD = 4096;

export interface ZipEntryInfo {
  name: string;
}

export type UnzippedEntries = Record<string, Uint8Array>;

function findEocdOffset(view: DataView, byteLength: number): number {
  const minOffset = Math.max(0, byteLength - 65_557);
  for (let offset = byteLength - 22; offset >= minOffset; offset--) {
    if (view.getUint32(offset, true) === SIG_EOCD) return offset;
  }
  throw new Error("Invalid ZIP archive: EOCD record not found");
}

export async function unzipAsync(
  data: Uint8Array,
  filter?: (entry: ZipEntryInfo) => boolean,
): Promise<UnzippedEntries> {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const eocdOffset = findEocdOffset(view, data.byteLength);
  const entryCount = view.getUint16(eocdOffset + 10, true);
  const cdSize = view.getUint32(eocdOffset + 12, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  const cdEnd = cdOffset + cdSize;
  if (cdEnd > data.byteLength) {
    throw new Error("Invalid ZIP archive: central directory out of bounds");
  }

  interface PendingEntry {
    name: string;
    method: number;
    compressed: Uint8Array;
  }

  const pending: PendingEntry[] = [];
  let cursor = cdOffset;

  for (let i = 0; i < entryCount && cursor < cdEnd; i++) {
    if (view.getUint32(cursor, true) !== SIG_CENTRAL) {
      throw new Error("Invalid ZIP archive: malformed central directory entry");
    }
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localHeaderOffset = view.getUint32(cursor + 42, true);

    const name = utf8Decoder.decode(
      data.subarray(cursor + 46, cursor + 46 + nameLen),
    );
    cursor += 46 + nameLen + extraLen + commentLen;

    if (filter && !filter({ name })) continue;
    if (name.endsWith("/")) {
      pending.push({
        name,
        method: METHOD_STORE,
        compressed: new Uint8Array(0),
      });
      continue;
    }

    if (
      localHeaderOffset + 30 > data.byteLength ||
      view.getUint32(localHeaderOffset, true) !== SIG_LOCAL
    ) {
      throw new Error(`Invalid ZIP local header for '${name}'`);
    }
    const localNameLen = view.getUint16(localHeaderOffset + 26, true);
    const localExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + localNameLen + localExtraLen;
    const dataEnd = dataStart + compressedSize;
    if (dataEnd > data.byteLength) {
      throw new Error(`Invalid ZIP entry bounds for '${name}'`);
    }

    pending.push({
      name,
      method,
      compressed: data.subarray(dataStart, dataEnd),
    });
  }

  const out: UnzippedEntries = {};
  const asyncTasks: Promise<void>[] = [];
  for (const { name, method, compressed } of pending) {
    if (method === METHOD_STORE) {
      out[name] = compressed.slice();
    } else if (method === METHOD_DEFLATE) {
      if (compressed.byteLength <= SYNC_ZLIB_THRESHOLD) {
        const inflated = zlib.inflateRawSync(compressed);
        out[name] = new Uint8Array(
          inflated.buffer,
          inflated.byteOffset,
          inflated.byteLength,
        );
      } else {
        asyncTasks.push(
          inflateRawAsync(compressed).then((inflated) => {
            out[name] = new Uint8Array(
              inflated.buffer,
              inflated.byteOffset,
              inflated.byteLength,
            );
          }),
        );
      }
    } else {
      throw new Error(
        `Unsupported ZIP compression method ${method} for '${name}'`,
      );
    }
  }
  if (asyncTasks.length) await Promise.all(asyncTasks);

  return out;
}

export async function zipAsync(
  data: Record<string, Uint8Array>,
  options: { level?: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 } = {},
): Promise<Uint8Array> {
  const level = options.level ?? 6;
  const method = level === 0 ? METHOD_STORE : METHOD_DEFLATE;
  const entries = Object.entries(data);

  const prepared = await Promise.all(
    entries.map(async ([name, raw]) => {
      const nameBytes = utf8Encoder.encode(name);
      const crc = zlib.crc32(raw) >>> 0;
      const payload =
        method === METHOD_STORE
          ? raw
          : raw.byteLength <= SYNC_ZLIB_THRESHOLD
            ? zlib.deflateRawSync(raw, { level })
            : await deflateRawAsync(raw, { level });
      return { nameBytes, raw, payload, crc };
    }),
  );

  let localTotal = 0;
  let cdTotal = 0;
  for (const item of prepared) {
    localTotal += 30 + item.nameBytes.byteLength + item.payload.byteLength;
    cdTotal += 46 + item.nameBytes.byteLength;
  }

  const out = new Uint8Array(localTotal + cdTotal + 22);
  const view = new DataView(out.buffer);
  const offsets: number[] = [];
  let offset = 0;

  for (const item of prepared) {
    offsets.push(offset);
    view.setUint32(offset, SIG_LOCAL, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 0x0800, true); // UTF-8 filename flag
    view.setUint16(offset + 8, method, true);
    view.setUint32(offset + 14, item.crc, true);
    view.setUint32(offset + 18, item.payload.byteLength, true);
    view.setUint32(offset + 22, item.raw.byteLength, true);
    view.setUint16(offset + 26, item.nameBytes.byteLength, true);
    out.set(item.nameBytes, offset + 30);
    out.set(item.payload, offset + 30 + item.nameBytes.byteLength);
    offset += 30 + item.nameBytes.byteLength + item.payload.byteLength;
  }

  const cdStart = offset;
  for (let i = 0; i < prepared.length; i++) {
    const item = prepared[i];
    view.setUint32(offset, SIG_CENTRAL, true);
    view.setUint16(offset + 4, 20, true);
    view.setUint16(offset + 6, 20, true);
    view.setUint16(offset + 8, 0x0800, true);
    view.setUint16(offset + 10, method, true);
    view.setUint32(offset + 16, item.crc, true);
    view.setUint32(offset + 20, item.payload.byteLength, true);
    view.setUint32(offset + 24, item.raw.byteLength, true);
    view.setUint16(offset + 28, item.nameBytes.byteLength, true);
    view.setUint32(offset + 42, offsets[i], true);
    out.set(item.nameBytes, offset + 46);
    offset += 46 + item.nameBytes.byteLength;
  }

  view.setUint32(offset, SIG_EOCD, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, cdTotal, true);
  view.setUint32(offset + 16, cdStart, true);

  return out;
}
