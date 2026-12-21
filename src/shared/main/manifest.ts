import { parseLua } from "../steam/luaScript.ts";
import { isValidHexKey, readDepotKeys } from "../steam/vdf.ts";
import { unzipAsync } from "./archive.ts";
import { AppError, formatError } from "./error.ts";

export interface DepotManifest {
  depot_id: number;
  manifest_id: string | null;
  decryption_key: string | null;
  manifest_filename: string | null;
  manifest_bytes: Uint8Array | null;
}

export interface ManifestBundle {
  app_id: number;
  source_id: string;
  depots: DepotManifest[];
  dlc_ids: number[];
  tokens: Array<[number, string]>;
}

const textDecoder = new TextDecoder("utf-8", { fatal: false });
const DIGITS_RE = /^\d+$/;

export function parseManifestFilename(
  filename: string,
): [number, string] | null {
  if (!filename.endsWith(".manifest")) return null;
  const stem = filename.slice(0, -".manifest".length);
  const idx = stem.indexOf("_");
  if (idx === -1) return null;
  const depotStr = stem.slice(0, idx);
  const manifestStr = stem.slice(idx + 1);
  if (!DIGITS_RE.test(depotStr) || !DIGITS_RE.test(manifestStr)) return null;
  return [Number(depotStr), manifestStr];
}

export function mergeDepot(
  map: Map<number, DepotManifest>,
  depotId: number,
  manifestId: string | null,
  key: string | null,
): void {
  const existing = map.get(depotId);
  if (existing) {
    if (!existing.decryption_key && key) existing.decryption_key = key;
    if (!existing.manifest_id && manifestId) existing.manifest_id = manifestId;
  } else {
    map.set(depotId, {
      depot_id: depotId,
      manifest_id: manifestId,
      decryption_key: key,
      manifest_filename: null,
      manifest_bytes: null,
    });
  }
}

export function isZipMagic(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

/**
 * Shared helper converting parsed Lua text into a ManifestBundle.
 */
export function luaTextToBundle(
  appIdHint: number,
  sourceId: string,
  text: string,
  fallbackAppId: number | null = appIdHint > 0 ? appIdHint : null,
): ManifestBundle | null {
  const parsed = parseLua(text, fallbackAppId);
  if (parsed.depots.length === 0 && parsed.dlc_ids.length === 0) {
    return null;
  }
  return {
    app_id: appIdHint > 0 ? appIdHint : parsed.app_id,
    source_id: sourceId,
    depots: parsed.depots.map((d) => ({
      depot_id: d.depot_id,
      manifest_id: d.manifest_id,
      decryption_key: d.decryption_key,
      manifest_filename: null,
      manifest_bytes: null,
    })),
    dlc_ids: parsed.dlc_ids,
    tokens: parsed.tokens,
  };
}

function buildBundleFromEntries(
  appIdHint: number,
  sourceId: string,
  entries: Record<string, Uint8Array>,
): ManifestBundle {
  const depotMap = new Map<number, DepotManifest>();
  const dlcIdSet = new Set<number>();
  const tokens: Array<[number, string]> = [];
  let detectedAppId = appIdHint;

  for (const [name, buf] of Object.entries(entries)) {
    if (name.endsWith("/")) continue;
    const lower = name.toLowerCase();
    const fname = name.slice(name.lastIndexOf("/") + 1);

    if (lower.endsWith(".lua")) {
      const text = textDecoder.decode(buf);
      const stem = fname.slice(0, -4);
      const fallback =
        detectedAppId > 0
          ? detectedAppId
          : DIGITS_RE.test(stem)
            ? Number(stem)
            : null;
      const parsed = parseLua(text, fallback);
      if (detectedAppId === 0 && parsed.app_id > 0) {
        detectedAppId = parsed.app_id;
      }
      for (const d of parsed.depots) {
        mergeDepot(depotMap, d.depot_id, d.manifest_id, d.decryption_key);
      }
      for (const dlc of parsed.dlc_ids) {
        dlcIdSet.add(dlc);
      }
      tokens.push(...parsed.tokens);
    } else if (
      lower.endsWith(".vdf") &&
      (lower.includes("key") || lower.includes("config"))
    ) {
      const text = textDecoder.decode(buf);
      for (const [depotId, key] of readDepotKeys(text)) {
        mergeDepot(depotMap, depotId, null, key);
      }
    } else if (lower.endsWith(".manifest")) {
      const parsedName = parseManifestFilename(fname);
      if (!parsedName) continue;
      const [depotId, manifestId] = parsedName;
      const existing = depotMap.get(depotId);
      if (existing) {
        existing.manifest_id = manifestId;
        existing.manifest_filename = fname;
        existing.manifest_bytes = buf;
      } else {
        depotMap.set(depotId, {
          depot_id: depotId,
          manifest_id: manifestId,
          decryption_key: null,
          manifest_filename: fname,
          manifest_bytes: buf,
        });
      }
    }
  }

  if (depotMap.size === 0 && dlcIdSet.size === 0) {
    throw AppError.archive(
      "Archive contains no .manifest, .lua, or key .vdf entries",
    );
  }

  return {
    app_id: detectedAppId,
    source_id: sourceId,
    depots: Array.from(depotMap.values()).sort(
      (a, b) => a.depot_id - b.depot_id,
    ),
    dlc_ids: Array.from(dlcIdSet),
    tokens,
  };
}

function isManifestZipEntry(file: { name: string }): boolean {
  if (file.name.endsWith("/")) return false;
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".lua") || lower.endsWith(".manifest")) return true;
  return (
    lower.endsWith(".vdf") &&
    (lower.includes("key") || lower.includes("config"))
  );
}

export async function parseZipBytesAsync(
  appIdHint: number,
  sourceId: string,
  data: Uint8Array,
): Promise<ManifestBundle> {
  let entries: Record<string, Uint8Array>;
  try {
    entries = await unzipAsync(data, isManifestZipEntry);
  } catch (err) {
    throw AppError.archive(formatError(err));
  }
  return buildBundleFromEntries(appIdHint, sourceId, entries);
}

export function validateHexKeyOrNull(raw: unknown): string | null {
  return typeof raw === "string" && isValidHexKey(raw)
    ? raw.trim().toLowerCase()
    : null;
}
