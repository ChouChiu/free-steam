import fsp from "node:fs/promises";
import path from "node:path";
import { writeFileAtomicAsync } from "@shared/main/fs.ts";
import type { Document } from "yaml";

const DIGITS_RE = /^\d+$/;

let yamlMod: Promise<typeof import("yaml")> | null = null;
function loadYaml(): Promise<typeof import("yaml")> {
  if (!yamlMod) yamlMod = import("yaml");
  return yamlMod;
}

export async function readSlsYamlDoc(filePath: string): Promise<Document> {
  const { parseDocument } = await loadYaml();
  try {
    const text = await fsp.readFile(filePath, "utf8");
    if (!text.trim()) return parseDocument("{}");
    return parseDocument(text);
  } catch {
    return parseDocument("{}");
  }
}

export function readAdditionalApps(doc: Document): Set<number> {
  const set = new Set<number>();
  const raw = doc.get("AdditionalApps", true);
  const seq =
    raw && typeof raw === "object" && "toJSON" in raw
      ? (raw as { toJSON: () => unknown }).toJSON()
      : doc.get("AdditionalApps");
  if (!Array.isArray(seq)) return set;

  for (const item of seq) {
    if (typeof item === "number" && Number.isFinite(item) && item >= 0) {
      set.add(Math.trunc(item));
    } else if (typeof item === "string" && DIGITS_RE.test(item.trim())) {
      set.add(Number(item.trim()));
    }
  }
  return set;
}

export async function writeAdditionalApps(
  filePath: string,
  doc: Document,
  apps: Set<number>,
): Promise<void> {
  const parent = path.dirname(filePath);
  if (parent && parent !== ".") {
    await fsp.mkdir(parent, { recursive: true });
  }
  try {
    await fsp.access(filePath);
    const bak = path.join(parent, "config.yaml.fs.bak");
    try {
      await fsp.access(bak);
    } catch {
      await fsp.copyFile(filePath, bak).catch(() => {});
    }
  } catch {
    // Source file doesn't exist yet
  }
  const sorted = Array.from(apps).sort((a, b) => a - b);
  doc.set("AdditionalApps", sorted);
  await writeFileAtomicAsync(filePath, doc.toString(), { ensureDir: false });
}
