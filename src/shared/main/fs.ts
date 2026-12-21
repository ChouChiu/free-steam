import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";

function buildTmpPath(filePath: string): string {
  const parent = path.dirname(filePath) || ".";
  return path.join(
    parent,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`,
  );
}

export function writeFileAtomic(
  filePath: string,
  data: string | Uint8Array,
): void {
  const parent = path.dirname(filePath) || ".";
  fs.mkdirSync(parent, { recursive: true });
  const tmpPath = buildTmpPath(filePath);
  try {
    fs.writeFileSync(tmpPath, data);
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      fs.unlinkSync(tmpPath);
    } catch {
      // Ignore cleanup failure
    }
    throw err;
  }
}

export async function writeFileAtomicAsync(
  filePath: string,
  data: string | Uint8Array,
  options?: { ensureDir?: boolean },
): Promise<void> {
  if (options?.ensureDir !== false) {
    const parent = path.dirname(filePath) || ".";
    await fsp.mkdir(parent, { recursive: true });
  }
  const tmpPath = buildTmpPath(filePath);
  try {
    await fsp.writeFile(tmpPath, data);
    await fsp.rename(tmpPath, filePath);
  } catch (err) {
    await fsp.unlink(tmpPath).catch(() => {});
    throw err;
  }
}
