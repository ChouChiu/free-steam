import fsp from "node:fs/promises";
import path from "node:path";
import { unzipAsync } from "@shared/main/archive.ts";
import { AppError, formatError } from "@shared/main/error.ts";

export async function pathExists(p: string): Promise<boolean> {
  try {
    await fsp.access(p);
    return true;
  } catch {
    return false;
  }
}

export async function writeVersionMarker(
  dir: string,
  version: string,
): Promise<void> {
  if (!(await pathExists(dir))) return;
  await fsp
    .writeFile(path.join(dir, ".freesteam-version"), version.trim(), "utf8")
    .catch(() => {});
}

export async function backupExistingFile(filePath: string): Promise<void> {
  if (!(await pathExists(filePath))) return;
  await fsp.copyFile(filePath, `${filePath}.bak`).catch(() => {});
}

function safeRelativePath(entryName: string): string | null {
  const normalized = path.posix.normalize(entryName.replace(/\\/g, "/"));
  if (
    !normalized ||
    normalized === "." ||
    normalized.startsWith("/") ||
    normalized.startsWith("../") ||
    normalized.includes("/../")
  ) {
    return null;
  }
  return normalized;
}

export async function extractZipSafely(
  bytes: Uint8Array,
  destDir: string,
): Promise<number> {
  await fsp.mkdir(destDir, { recursive: true });
  let entries: Record<string, Uint8Array>;
  try {
    entries = await unzipAsync(bytes);
  } catch (err) {
    throw AppError.backend(`Invalid ZIP archive: ${formatError(err)}`);
  }

  let extracted = 0;
  for (const [rawName, content] of Object.entries(entries)) {
    const rel = safeRelativePath(rawName);
    if (!rel) continue;
    const outPath = path.join(destDir, rel);
    if (rawName.endsWith("/")) {
      await fsp.mkdir(outPath, { recursive: true });
      continue;
    }
    await fsp.mkdir(path.dirname(outPath), { recursive: true });
    if (path.basename(outPath) === "SLSsteam.so") {
      await backupExistingFile(outPath);
    }
    await fsp.writeFile(outPath, content);
    extracted += 1;
  }
  return extracted;
}
