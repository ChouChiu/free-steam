import { AppError } from "@shared/main/error.ts";
import {
  type DepotManifest,
  isZipMagic,
  luaTextToBundle,
  type ManifestBundle,
  mergeDepot,
  parseZipBytesAsync,
  validateHexKeyOrNull,
} from "@shared/main/manifest.ts";
import { readDepotKeys } from "@shared/steam/vdf.ts";
import type { SourceConfig } from "@shared/types/index.ts";

export const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

function parseNonNegativeInt(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0) return raw;
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  return null;
}

function parseManifestId(raw: unknown): string | null {
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(Math.trunc(raw));
  }
  return null;
}

export function parseJsonManifestBundle(
  appId: number,
  sourceId: string,
  payload: Record<string, unknown>,
): ManifestBundle | null {
  for (const field of ["lua", "script"]) {
    if (typeof payload[field] === "string") {
      const bundle = luaTextToBundle(appId, sourceId, payload[field], appId);
      if (bundle) return bundle;
    }
  }

  const depots = new Map<number, DepotManifest>();
  if (Array.isArray(payload.keys)) {
    for (const item of payload.keys) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      const depotId = parseNonNegativeInt(entry.depotId ?? entry.depot_id);
      const key = validateHexKeyOrNull(entry.key ?? entry.decryption_key);
      const manifestId = parseManifestId(entry.manifestId ?? entry.manifest_id);
      if (depotId !== null && (key || manifestId)) {
        mergeDepot(depots, depotId, manifestId, key);
      }
    }
  }

  if (
    payload.depots &&
    typeof payload.depots === "object" &&
    !Array.isArray(payload.depots)
  ) {
    for (const [depotIdStr, rawDepot] of Object.entries(
      payload.depots as Record<string, unknown>,
    )) {
      if (
        !/^\d+$/.test(depotIdStr) ||
        !rawDepot ||
        typeof rawDepot !== "object"
      ) {
        continue;
      }
      const entry = rawDepot as Record<string, unknown>;
      const key = validateHexKeyOrNull(
        entry.key ?? entry.decryption_key ?? entry.DecryptionKey,
      );
      const manifestId = parseManifestId(entry.manifest_id ?? entry.manifestId);
      if (key || manifestId) {
        mergeDepot(depots, Number(depotIdStr), manifestId, key);
      }
    }
  }

  if (!depots.size) return null;
  return {
    app_id: appId,
    source_id: sourceId,
    depots: [...depots.values()].sort((a, b) => a.depot_id - b.depot_id),
    dlc_ids: [],
    tokens: [],
  };
}

export async function parsePayloadBytes(
  appId: number,
  source: SourceConfig,
  contentType: string,
  bytes: Uint8Array,
  decodedText?: string,
): Promise<ManifestBundle> {
  if (contentType.includes("zip") || isZipMagic(bytes)) {
    return parseZipBytesAsync(appId, source.id, bytes);
  }
  const body = decodedText ?? utf8Decoder.decode(bytes);
  if (
    !decodedText &&
    (contentType.includes("json") || body.trimStart().startsWith("{"))
  ) {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === "object") {
        const bundle = parseJsonManifestBundle(
          appId,
          source.id,
          parsed as Record<string, unknown>,
        );
        if (bundle) return bundle;
      }
    } catch {
      // Not valid JSON; continue trying VDF/Lua formats
    }
  }

  if (body.includes("DecryptionKey")) {
    const keys = readDepotKeys(body);
    if (keys.size) {
      return {
        app_id: appId,
        source_id: source.id,
        depots: [...keys.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([depot_id, decryption_key]) => ({
            depot_id,
            manifest_id: null,
            decryption_key,
            manifest_filename: null,
            manifest_bytes: null,
          })),
        dlc_ids: [],
        tokens: [],
      };
    }
  }

  const luaBundle = luaTextToBundle(appId, source.id, body, appId);
  if (!luaBundle) {
    throw AppError.source(
      `[${source.name}] Unrecognized response format for AppID ${appId}`,
    );
  }
  return luaBundle;
}
