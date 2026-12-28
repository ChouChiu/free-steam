import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

export function verifyAsarHeader(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 16) {
    throw new Error("Invalid app.asar: file too small");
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
    throw new Error("Invalid app.asar: malformed pickle header");
  }
  const headerJson = bytes.subarray(16, 16 + headerStringSize).toString("utf8");
  const parsed = JSON.parse(headerJson);
  if (!parsed || typeof parsed !== "object" || !parsed.files) {
    throw new Error("Invalid app.asar: missing root files table");
  }
}

async function isRegularFile(target) {
  try {
    return (await fs.lstat(target)).isFile();
  } catch {
    return false;
  }
}

export async function findUnpackedAsar(stagingDir) {
  let entries;
  try {
    entries = await fs.readdir(stagingDir, { withFileTypes: true });
  } catch {
    return null;
  }
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const base = path.join(stagingDir, entry.name);
    const direct = path.join(base, "resources", "app.asar");
    if (await isRegularFile(direct)) return direct;
    if (entry.name.startsWith("mac")) {
      const sub = await fs
        .readdir(base, { withFileTypes: true })
        .catch(() => []);
      for (const item of sub) {
        if (item.isDirectory() && item.name.endsWith(".app")) {
          const macAsar = path.join(
            base,
            item.name,
            "Contents",
            "Resources",
            "app.asar",
          );
          if (await isRegularFile(macAsar)) return macAsar;
        }
      }
    }
  }
  return null;
}

export async function resolveElectronVersion(root) {
  try {
    const raw = await fs.readFile(
      path.join(root, "node_modules", "electron", "package.json"),
      "utf8",
    );
    const parsed = JSON.parse(raw);
    if (typeof parsed.version === "string" && parsed.version.trim()) {
      return parsed.version.trim();
    }
  } catch {}
  const pkg = JSON.parse(
    await fs.readFile(path.join(root, "package.json"), "utf8"),
  );
  const spec =
    pkg.devDependencies?.electron ?? pkg.dependencies?.electron ?? "";
  return String(spec).replace(/^[~^>=<\s]+/, "");
}

function sha512Base64(bytes) {
  return createHash("sha512").update(bytes).digest("base64");
}

function deterministicGzip(raw) {
  const compressed = gzipSync(raw, { level: 9 });
  if (compressed.length >= 10) {
    compressed[4] = 0;
    compressed[5] = 0;
    compressed[6] = 0;
    compressed[7] = 0;
    compressed[9] = 0xff;
  }
  return compressed;
}

export async function buildAsarUpdateArtifacts({
  root,
  staging,
  workDir,
  version,
  electronVersion,
}) {
  const asarPath = await findUnpackedAsar(staging);
  if (!asarPath) return null;

  const pkgVersion =
    version ??
    JSON.parse(await fs.readFile(path.join(root, "package.json"), "utf8"))
      .version;
  const resolvedElectron =
    electronVersion ?? (await resolveElectronVersion(root));

  const raw = await fs.readFile(asarPath);
  verifyAsarHeader(raw);

  const uncompressedSize = raw.length;
  const uncompressedSha512 = sha512Base64(raw);
  const compressed = deterministicGzip(raw);

  const roundTrip = gunzipSync(compressed);
  if (
    roundTrip.length !== uncompressedSize ||
    sha512Base64(roundTrip) !== uncompressedSha512
  ) {
    throw new Error("Incremental ASAR round-trip verification failed");
  }

  const file = `app-update-${pkgVersion}.asar.gz`;
  const targetFile = path.join(workDir, file);
  await fs.writeFile(targetFile, compressed);

  const manifest = {
    schemaVersion: 1,
    version: pkgVersion,
    electronVersion: resolvedElectron,
    asar: {
      file,
      compression: "gzip",
      size: compressed.length,
      sha512: sha512Base64(compressed),
      uncompressedSize,
      uncompressedSha512,
    },
  };

  await fs.writeFile(
    path.join(workDir, "app-update.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  return manifest;
}
