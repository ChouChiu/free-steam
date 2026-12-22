import fsp from "node:fs/promises";
import path from "node:path";

export async function writeFileAtomicAsync(
  fp: string,
  data: string | Uint8Array,
  o?: { ensureDir?: boolean },
) {
  const p = path.dirname(fp) || ".";
  if (o?.ensureDir !== false) await fsp.mkdir(p, { recursive: true });
  const tmp = path.join(
    p,
    `.${path.basename(fp)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2, 8)}.tmp`,
  );
  try {
    await fsp.writeFile(tmp, data);
    await fsp.rename(tmp, fp);
  } catch (e) {
    await fsp.unlink(tmp).catch(() => {});
    throw e;
  }
}
