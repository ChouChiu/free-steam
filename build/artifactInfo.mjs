import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import fs from "node:fs/promises";
import path from "node:path";

export function artifactBasename(value) {
  if (
    typeof value !== "string" ||
    !value ||
    value === "." ||
    value === ".." ||
    value.includes("/") ||
    value.includes(String.fromCharCode(92)) ||
    value.includes(String.fromCharCode(0))
  ) {
    throw new Error(`Invalid artifact filename: ${String(value)}`);
  }
  return value;
}

export async function digestArtifact(file) {
  const stat = await fs.lstat(file);
  if (!stat.isFile() || stat.size === 0) {
    throw new Error(`Expected a nonempty regular artifact: ${file}`);
  }
  const sha512 = createHash("sha512");
  const sha256 = createHash("sha256");
  let size = 0;
  for await (const bytes of createReadStream(file)) {
    sha512.update(bytes);
    sha256.update(bytes);
    size += bytes.length;
  }
  if (size !== stat.size)
    throw new Error(`Artifact changed while hashing: ${file}`);
  return {
    size,
    sha512: sha512.digest("base64"),
    sha256: sha256.digest("hex"),
  };
}

export async function recordArtifact(event) {
  if (!event.file) return;
  const file = path.resolve(event.file);
  const filename = artifactBasename(path.basename(file));
  const publishedName = artifactBasename(event.safeArtifactName ?? filename);
  const digest = await digestArtifact(file);
  const builderInfo = event.updateInfo ?? {};
  const sourceFilename = filename.endsWith(".blockmap")
    ? filename.slice(0, -".blockmap".length)
    : null;
  if (
    !sourceFilename &&
    ((builderInfo.sha512 && builderInfo.sha512 !== digest.sha512) ||
      (builderInfo.size != null && builderInfo.size !== digest.size))
  ) {
    throw new Error(
      `Builder metadata already differs from artifact bytes: ${filename}`,
    );
  }
  const dir = path.join(path.dirname(file), ".artifact-info");
  await fs.mkdir(dir, { recursive: true });
  const key = createHash("sha256").update(filename).digest("hex");
  await fs.writeFile(
    path.join(dir, `${key}.json`),
    JSON.stringify(
      { filename, publishedName, ...digest, builderInfo, sourceFilename },
      null,
      2,
    ) + String.fromCharCode(10),
    { flag: "wx" },
  );
}
