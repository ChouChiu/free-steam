import { AppError } from "@shared/main/error.ts";
import {
  type DepotManifest,
  isZipMagic,
  luaTextToBundle,
  type ManifestBundle,
  mergeDepot,
  parseManifestFilename,
  parseZipBytesAsync,
  validateHexKeyOrNull,
} from "@shared/main/manifest.ts";
import { readDepotKeys } from "@shared/steam/vdf.ts";
import type { SourceConfig } from "@shared/types/index.ts";

export { isZipMagic, mergeDepot, parseManifestFilename, parseZipBytesAsync };

function parseU32Field(val: unknown): number | null {
  if (typeof val === "number" && Number.isInteger(val) && val >= 0) {
    return val;
  }
  if (typeof val === "string" && /^\d+$/.test(val.trim())) {
    return Number(val.trim());
  }
  return null;
}

function parseManifestIdField(val: unknown): string | null {
  if (typeof val === "string" && val.trim()) return val.trim();
  if (typeof val === "number" && Number.isFinite(val)) {
    return String(Math.trunc(val));
  }
  return null;
}

export function extractDownloadUrlFromObject(
  json: Record<string, unknown>,
): string | null {
  for (const field of ["download_url", "zip_url", "manifest_url", "url"]) {
    const val = json[field];
    if (typeof val === "string") {
      const trimmed = val.trim();
      if (trimmed.startsWith("https://") || trimmed.startsWith("http://")) {
        return trimmed;
      }
    }
  }
  return null;
}

export function parseJsonObjectManifest(
  appId: number,
  sourceId: string,
  json: Record<string, unknown>,
): ManifestBundle | null {
  for (const field of ["lua", "script"]) {
    const luaText = json[field];
    if (typeof luaText === "string") {
      const bundle = luaTextToBundle(appId, sourceId, luaText, appId);
      if (bundle) return bundle;
    }
  }

  const depotMap = new Map<number, DepotManifest>();

  if (Array.isArray(json.keys)) {
    for (const item of json.keys) {
      if (!item || typeof item !== "object") continue;
      const obj = item as Record<string, unknown>;
      const depotId = parseU32Field(obj.depotId ?? obj.depot_id);
      if (depotId === null) continue;
      const key = validateHexKeyOrNull(obj.key ?? obj.decryption_key);
      const manifestId = parseManifestIdField(
        obj.manifestId ?? obj.manifest_id,
      );
      if (key || manifestId) {
        mergeDepot(depotMap, depotId, manifestId, key);
      }
    }
  }

  if (
    json.depots &&
    typeof json.depots === "object" &&
    !Array.isArray(json.depots)
  ) {
    for (const [k, v] of Object.entries(
      json.depots as Record<string, unknown>,
    )) {
      if (!/^\d+$/.test(k) || !v || typeof v !== "object") continue;
      const obj = v as Record<string, unknown>;
      const key = validateHexKeyOrNull(
        obj.key ?? obj.decryption_key ?? obj.DecryptionKey,
      );
      const manifestId = parseManifestIdField(
        obj.manifest_id ?? obj.manifestId,
      );
      if (key || manifestId) {
        mergeDepot(depotMap, Number(k), manifestId, key);
      }
    }
  }

  if (depotMap.size === 0) return null;

  return {
    app_id: appId,
    source_id: sourceId,
    depots: Array.from(depotMap.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([, d]) => d),
    dlc_ids: [],
    tokens: [],
  };
}

export function parseJsonManifestResponse(
  appId: number,
  sourceId: string,
  text: string,
): ManifestBundle | null {
  try {
    const parsed = JSON.parse(text);
    if (!parsed || typeof parsed !== "object") return null;
    return parseJsonObjectManifest(
      appId,
      sourceId,
      parsed as Record<string, unknown>,
    );
  } catch {
    return null;
  }
}

const textDecoder = new TextDecoder("utf-8", { fatal: false });

export async function parseBytesAsBundle(
  appId: number,
  src: SourceConfig,
  contentType: string,
  bytes: Uint8Array,
  preDecodedText?: string,
  skipJsonCheck = false,
): Promise<ManifestBundle> {
  if (contentType.includes("zip") || isZipMagic(bytes)) {
    return parseZipBytesAsync(appId, src.id, bytes);
  }

  const text = preDecodedText ?? textDecoder.decode(bytes);
  if (
    !skipJsonCheck &&
    (contentType.includes("json") || text.trimStart().startsWith("{"))
  ) {
    const bundle = parseJsonManifestResponse(appId, src.id, text);
    if (bundle) return bundle;
  }

  if (text.includes("DecryptionKey")) {
    const keys = readDepotKeys(text);
    if (keys.size > 0) {
      const depots: DepotManifest[] = Array.from(keys.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([depotId, key]) => ({
          depot_id: depotId,
          manifest_id: null,
          decryption_key: key,
          manifest_filename: null,
          manifest_bytes: null,
        }));
      return {
        app_id: appId,
        source_id: src.id,
        depots,
        dlc_ids: [],
        tokens: [],
      };
    }
  }

  const bundle = luaTextToBundle(appId, src.id, text, appId);
  if (!bundle) {
    throw AppError.source(
      `[${src.name}] Unrecognized response format for AppID ${appId}`,
    );
  }

  return bundle;
}
