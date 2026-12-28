import { describe, expect, test } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { prunePakBuffer, pruneResourcesPakFile } from "./prunePak.mjs";

function buildPakV5(
  resources: { id: number; data: Buffer }[],
  aliases: { id: number; index: number }[] = [],
): Buffer {
  const headerSize = 12 + (resources.length + 1) * 6 + aliases.length * 4;
  const payloadSize = resources.reduce((sum, r) => sum + r.data.byteLength, 0);
  const buf = Buffer.alloc(headerSize + payloadSize);
  buf.writeUInt32LE(5, 0);
  buf.writeUInt8(1, 4);
  buf.writeUInt16LE(resources.length, 8);
  buf.writeUInt16LE(aliases.length, 10);

  let tOff = 12;
  let dOff = headerSize;
  for (const r of resources) {
    buf.writeUInt16LE(r.id, tOff);
    buf.writeUInt32LE(dOff, tOff + 2);
    tOff += 6;
    r.data.copy(buf, dOff);
    dOff += r.data.byteLength;
  }
  buf.writeUInt16LE(0, tOff);
  buf.writeUInt32LE(dOff, tOff + 2);
  tOff += 6;
  for (const a of aliases) {
    buf.writeUInt16LE(a.id, tOff);
    buf.writeUInt16LE(a.index, tOff + 2);
    tOff += 4;
  }
  return buf;
}

function makeChromiumBrotli(text: string): Buffer {
  const raw = Buffer.from(text, "utf8");
  const compressed = zlib.brotliCompressSync(raw);
  const header = Buffer.alloc(8);
  header[0] = 0x1e;
  header[1] = 0x9b;
  header.writeUIntLE(raw.byteLength, 2, 6);
  return Buffer.concat([header, compressed]);
}

describe("prunePakBuffer", () => {
  test("retains unknown PAK versions byte-for-byte", async () => {
    const dir = await fs.mkdtemp(
      path.join(os.tmpdir(), "free-steam-pak-test-"),
    );
    try {
      const file = path.join(dir, "resources.pak");
      const bytes = Buffer.alloc(24, 0x44);
      bytes.writeUInt32LE(6);
      await fs.writeFile(file, bytes);
      expect(await pruneResourcesPakFile(file)).toBeNull();
      expect(await fs.readFile(file)).toEqual(bytes);
      expect(() => prunePakBuffer(bytes)).toThrow("Unsupported PAK version");
    } finally {
      await fs.rm(dir, { recursive: true, force: true });
    }
  });

  test("rejects unsupported encoding and table-overlapping entries", () => {
    const pak = buildPakV5([{ id: 1, data: Buffer.from("fLaC") }]);
    const encoding = Buffer.from(pak);
    encoding.writeUInt8(3, 4);
    expect(() => prunePakBuffer(encoding)).toThrow("Unsupported PAK encoding");
    const bounds = Buffer.from(pak);
    bounds.writeUInt32LE(0, 14);
    expect(() => prunePakBuffer(bounds)).toThrow("entry bounds");
  });

  test("rejects out-of-range alias targets", () => {
    const pak = buildPakV5(
      [{ id: 1, data: Buffer.from("keep") }],
      [{ id: 2, index: 1 }],
    );
    expect(() => prunePakBuffer(pak)).toThrow("alias target");
  });

  test("strips FLAC audio and DevTools bundles while keeping core Blink resources and aliases", () => {
    const flacPayload = Buffer.concat([
      Buffer.from("fLaC"),
      Buffer.alloc(2048, 0xaa),
    ]);
    const devtoolsPayload = makeChromiumBrotli(
      'import * as Common from "../../core/common/common.js"; // DevToolsAPI front_end/panels/elements',
    );
    const uaCssPayload = makeChromiumBrotli(
      "/* The default style sheet used to render HTML. */ body { display: block; }",
    );
    const plainPayload = Buffer.from("plain-resource-data");

    const pak = buildPakV5(
      [
        { id: 100, data: flacPayload },
        { id: 200, data: devtoolsPayload },
        { id: 300, data: uaCssPayload },
        { id: 400, data: plainPayload },
      ],
      [{ id: 999, index: 3 }],
    );

    const res = prunePakBuffer(pak);
    expect(res.flacStripped).toBe(1);
    expect(res.devtoolsStripped).toBe(1);
    expect(res.bytesSaved).toBe(
      flacPayload.byteLength + devtoolsPayload.byteLength,
    );
    expect(res.outputBytes).toBe(pak.byteLength - res.bytesSaved);

    const out = res.buffer;
    expect(out.readUInt32LE(0)).toBe(5);
    expect(out.readUInt16LE(8)).toBe(4);
    expect(out.readUInt16LE(10)).toBe(1);

    const readEntry = (idx: number) => {
      const start = out.readUInt32LE(12 + idx * 6 + 2);
      const end = out.readUInt32LE(12 + (idx + 1) * 6 + 2);
      return out.subarray(start, end);
    };

    expect(readEntry(0).byteLength).toBe(0);
    expect(readEntry(1).byteLength).toBe(0);
    expect(readEntry(2).equals(uaCssPayload)).toBe(true);
    expect(readEntry(3).equals(plainPayload)).toBe(true);
  });
});
