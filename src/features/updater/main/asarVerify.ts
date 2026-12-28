import { createHash } from "node:crypto";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { AppUpdateManifest } from "./manifest.ts";

const gunzipAsync = promisify(gunzip);

export const MAX_ASAR_COMPRESSED_BYTES = 64 * 1024 * 1024;
export const MAX_ASAR_UNCOMPRESSED_BYTES = 128 * 1024 * 1024;

export function sha512Base64(bytes: Uint8Array): string {
  return createHash("sha512").update(bytes).digest("base64");
}

export function verifyAsarHeader(bytes: Buffer): void {
  if (bytes.length < 16) {
    throw new Error("Invalid ASAR archive: payload too small");
  }
  const pickleHeaderSize = bytes.readUInt32LE(0);
  const headerSize = bytes.readUInt32LE(4);
  const headerStringSize = bytes.readUInt32LE(12);
  if (
    pickleHeaderSize !== 4 ||
    headerSize < 8 ||
    headerStringSize === 0 ||
    16 + headerStringSize > bytes.length
  ) {
    throw new Error("Invalid ASAR archive: malformed pickle header");
  }
  const headerJson = bytes.subarray(16, 16 + headerStringSize).toString("utf8");
  const parsed = JSON.parse(headerJson) as { files?: unknown };
  if (!parsed || typeof parsed !== "object" || !parsed.files) {
    throw new Error("Invalid ASAR archive: missing root files table");
  }
}

export async function verifyAndDecompressAsar(
  compressed: Buffer,
  spec: AppUpdateManifest["asar"],
): Promise<Buffer> {
  if (compressed.length !== spec.size) {
    throw new Error(
      `Compressed size mismatch: expected ${spec.size}, got ${compressed.length}`,
    );
  }
  if (sha512Base64(compressed) !== spec.sha512) {
    throw new Error("Compressed ASAR SHA-512 checksum mismatch");
  }
  const raw = await gunzipAsync(compressed, {
    maxOutputLength: Math.min(
      MAX_ASAR_UNCOMPRESSED_BYTES,
      spec.uncompressedSize + 1024,
    ),
  });
  if (raw.length !== spec.uncompressedSize) {
    throw new Error(
      `Uncompressed size mismatch: expected ${spec.uncompressedSize}, got ${raw.length}`,
    );
  }
  if (sha512Base64(raw) !== spec.uncompressedSha512) {
    throw new Error("Uncompressed ASAR SHA-512 checksum mismatch");
  }
  verifyAsarHeader(raw);
  return raw;
}
