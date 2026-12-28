import fs from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { inflateRawSync } from "node:zlib";
import { dump, JSON_SCHEMA, load } from "js-yaml";
import { artifactBasename, digestArtifact } from "../build/artifactInfo.mjs";
import { buildAsarUpdateArtifacts } from "../build/asarUpdate.mjs";
import { recompressDebWithBcjXz } from "../build/recompressDeb.mjs";

const ROOT = path.resolve(import.meta.dirname, "..");

async function exists(file) {
  try {
    await fs.lstat(file);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

export async function prepareStaging(root = ROOT) {
  const release = path.join(path.resolve(root), "release");
  const staging = path.join(release, "staging");
  const finalized = path.join(release, "finalized");
  if (await exists(finalized))
    throw new Error(
      `Finalized release already exists; archive it before packaging again: ${finalized}`,
    );
  await fs.mkdir(release, { recursive: true });
  if (await exists(staging)) {
    const stat = await fs.lstat(staging);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new Error("Staging must be a regular directory");
    const archive = path.join(
      release,
      `staging-previous-${Date.now()}-${process.pid}`,
    );
    await fs.rename(staging, archive);
    console.log(`Archived previous staging: ${archive}`);
  }
  await fs.mkdir(staging);
  return staging;
}

export async function verifyAppImageBlockmap(file, expectedSize) {
  const stat = await fs.stat(file);
  if (
    !Number.isSafeInteger(expectedSize) ||
    expectedSize <= 0 ||
    expectedSize > stat.size - 4
  ) {
    throw new Error(`Missing or invalid AppImage blockMapSize: ${file}`);
  }
  const handle = await fs.open(file, "r");
  try {
    const footer = Buffer.alloc(4);
    await handle.read(footer, 0, 4, stat.size - 4);
    if (footer.readUInt32BE(0) !== expectedSize)
      throw new Error(`AppImage blockmap footer differs: ${file}`);
    const compressed = Buffer.alloc(expectedSize);
    const position = stat.size - expectedSize - 4;
    const { bytesRead } = await handle.read(
      compressed,
      0,
      expectedSize,
      position,
    );
    if (bytesRead !== expectedSize)
      throw new Error("Truncated AppImage blockmap");
    const map = JSON.parse(
      inflateRawSync(compressed, {
        maxOutputLength: 32 * 1024 * 1024,
      }).toString(),
    );
    if (
      map.version !== "2" ||
      !Array.isArray(map.files) ||
      map.files.length !== 1
    ) {
      throw new Error("Unsupported AppImage blockmap structure");
    }
    const entry = map.files[0];
    if (
      entry.offset !== 0 ||
      !Array.isArray(entry.sizes) ||
      !Array.isArray(entry.checksums) ||
      entry.sizes.length !== entry.checksums.length ||
      !entry.sizes.every((size) => Number.isSafeInteger(size) && size > 0) ||
      entry.sizes.reduce((sum, size) => sum + size, 0) !== position
    ) {
      throw new Error("AppImage blockmap does not cover its payload");
    }
    return expectedSize;
  } finally {
    await handle.close();
  }
}

async function readRecords(staging) {
  const dir = path.join(staging, ".artifact-info");
  const records = [];
  for (const name of await fs.readdir(dir)) {
    if (!name.endsWith(".json")) throw new Error("Unexpected artifact record");
    const record = JSON.parse(await fs.readFile(path.join(dir, name), "utf8"));
    artifactBasename(record.filename);
    artifactBasename(record.publishedName);
    records.push(record);
  }
  if (!records.length)
    throw new Error("Staging contains no builder artifact records");
  const names = new Set();
  const published = new Set();
  for (const record of records) {
    if (names.has(record.filename) || published.has(record.publishedName))
      throw new Error("Duplicate artifact name mapping");
    names.add(record.filename);
    published.add(record.publishedName);
  }
  return records;
}

async function metadataFiles(dir, prefix = "") {
  const files = [];
  for (const entry of await fs.readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name.includes("unpacked")) continue;
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory())
      files.push(
        ...(await metadataFiles(path.join(dir, entry.name), relative)),
      );
    else if (
      entry.isFile() &&
      /^[^.]+[.]yml$/.test(entry.name) &&
      !entry.name.startsWith("builder-")
    )
      files.push(relative);
  }
  return files;
}

export function correctUpdateMetadata(info, artifacts) {
  if (!info || !Array.isArray(info.files) || !info.files.length)
    throw new Error("Invalid update metadata files");
  const resolve = (name) => {
    artifactBasename(name);
    const matches = artifacts.filter(
      (artifact) =>
        artifact.filename === name || artifact.publishedName === name,
    );
    if (matches.length !== 1)
      throw new Error(`Unresolved or ambiguous update artifact: ${name}`);
    return matches[0];
  };
  const next = {
    ...info,
    files: info.files.map((file) => {
      const artifact = resolve(file.url);
      const corrected = {
        ...file,
        url: artifact.publishedName,
        sha512: artifact.sha512,
        size: artifact.size,
      };
      if (file.sha2 != null) corrected.sha2 = artifact.sha256;
      if (file.sha256 != null) corrected.sha256 = artifact.sha256;
      if (artifact.blockMapSize != null)
        corrected.blockMapSize = artifact.blockMapSize;
      else if (file.blockMapSize != null)
        throw new Error(`Unexpected embedded blockmap: ${file.url}`);
      return corrected;
    }),
  };
  const primary = resolve(info.path ?? info.files[0].url);
  next.path = primary.publishedName;
  next.sha512 = primary.sha512;
  if (info.size != null) next.size = primary.size;
  if (info.sha2 != null) next.sha2 = primary.sha256;
  if (info.sha256 != null) next.sha256 = primary.sha256;
  if (info.blockMapSize != null) {
    if (primary.blockMapSize == null)
      throw new Error("Unexpected top-level blockmap");
    next.blockMapSize = primary.blockMapSize;
  }
  if (info.packages != null) {
    next.packages = Object.fromEntries(
      Object.entries(info.packages).map(([arch, pkg]) => {
        const artifact = resolve(pkg.path);
        return [
          arch,
          {
            ...pkg,
            path: artifact.publishedName,
            size: artifact.size,
            sha512: artifact.sha512,
            ...(pkg.file == null ? {} : { file: artifact.publishedName }),
            ...(pkg.sha2 == null ? {} : { sha2: artifact.sha256 }),
            ...(pkg.sha256 == null ? {} : { sha256: artifact.sha256 }),
          },
        ];
      }),
    );
  }
  return next;
}

export async function finalizeRelease({
  root = ROOT,
  recompressDeb = recompressDebWithBcjXz,
} = {}) {
  const release = path.join(path.resolve(root), "release");
  const staging = path.join(release, "staging");
  const finalized = path.join(release, "finalized");
  if (await exists(finalized))
    throw new Error(
      `Finalized release already exists; archive it before retrying: ${finalized}`,
    );
  const stat = await fs.lstat(staging);
  if (!stat.isDirectory() || stat.isSymbolicLink())
    throw new Error("Staging must be a regular directory");
  const records = await readRecords(staging);
  for (const record of records) {
    if (!record.sourceFilename) continue;
    const source = records.find(
      (candidate) => candidate.filename === record.sourceFilename,
    );
    if (
      !source ||
      (record.builderInfo.sha512 &&
        record.builderInfo.sha512 !== source.sha512) ||
      (record.builderInfo.size != null &&
        record.builderInfo.size !== source.size)
    ) {
      throw new Error(`Sidecar source metadata differs: ${record.filename}`);
    }
  }
  const metadata = await metadataFiles(staging);
  if (!metadata.length)
    throw new Error(
      "No update metadata generated; configure a publish provider with --publish never",
    );
  const work = await fs.mkdtemp(path.join(release, ".finalizing-"));
  try {
    const artifacts = [];
    for (const record of records) {
      const source = path.join(staging, record.filename);
      const before = await digestArtifact(source);
      if (before.size !== record.size || before.sha512 !== record.sha512)
        throw new Error(
          `Staged artifact changed after builder: ${record.filename}`,
        );
      const destination = path.join(work, record.publishedName);
      await fs.copyFile(source, destination);
      await fs.chmod(destination, (await fs.stat(source)).mode & 0o777);
      const copied = await digestArtifact(destination);
      if (copied.size !== record.size || copied.sha512 !== record.sha512)
        throw new Error(`Artifact copy differs: ${record.filename}`);
      let deb = null;
      if (record.filename.endsWith(".deb"))
        deb = await recompressDeb(destination);
      const digest = await digestArtifact(destination);
      if (!deb && digest.sha512 !== record.sha512)
        throw new Error(`Artifact copy differs: ${record.filename}`);
      let blockMapSize;
      if (record.filename.endsWith(".AppImage"))
        blockMapSize = await verifyAppImageBlockmap(
          destination,
          record.builderInfo?.blockMapSize,
        );
      artifacts.push({
        filename: record.filename,
        publishedName: record.publishedName,
        original: {
          size: record.size,
          sha512: record.sha512,
          sha256: record.sha256,
        },
        ...digest,
        ...(blockMapSize == null ? {} : { blockMapSize }),
        ...(deb == null ? {} : { deb }),
      });
    }
    for (const relative of metadata) {
      const info = load(
        await fs.readFile(path.join(staging, relative), "utf8"),
        { schema: JSON_SCHEMA },
      );
      const corrected = correctUpdateMetadata(info, artifacts);
      const destination = path.join(work, relative);
      await fs.mkdir(path.dirname(destination), { recursive: true });
      await fs.writeFile(
        destination,
        dump(corrected, { schema: JSON_SCHEMA, noRefs: true, lineWidth: -1 }),
      );
      const reread = load(await fs.readFile(destination, "utf8"), {
        schema: JSON_SCHEMA,
      });
      if (
        JSON.stringify(reread) !==
        JSON.stringify(correctUpdateMetadata(reread, artifacts))
      )
        throw new Error(`Final metadata verification failed: ${relative}`);
    }
    const asarUpdate = await buildAsarUpdateArtifacts({
      root: path.resolve(root),
      staging,
      workDir: work,
    });
    for (const artifact of artifacts) {
      const digest = await digestArtifact(
        path.join(work, artifact.publishedName),
      );
      if (digest.size !== artifact.size || digest.sha512 !== artifact.sha512)
        throw new Error("Final artifact integrity check failed");
    }
    await fs.writeFile(
      path.join(work, "artifact-manifest.json"),
      JSON.stringify(
        {
          artifacts,
          metadata,
          ...(asarUpdate ? { asarUpdate } : {}),
        },
        null,
        2,
      ) + String.fromCharCode(10),
    );
    if (await exists(finalized))
      throw new Error("Finalized directory appeared during finalization");
    await fs.rename(work, finalized);
    return { directory: finalized, artifacts, metadata, asarUpdate };
  } catch (error) {
    await fs.rm(work, { recursive: true, force: true });
    throw error;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    if (process.argv.slice(2).join(" ") === "--prepare") await prepareStaging();
    else if (process.argv.length === 2) {
      const result = await finalizeRelease();
      console.log(
        `Finalized ${result.artifacts.length} artifacts: ${result.directory}`,
      );
    } else
      throw new Error("Usage: node scripts/finalize-release.mjs [--prepare]");
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
}
