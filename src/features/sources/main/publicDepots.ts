import { AppError } from "@shared/main/error.ts";
import type { DepotManifest, ManifestBundle } from "@shared/main/manifest.ts";

export interface PublicDepotEntry {
  depotId: number;
  manifestId: string | null;
  dlcAppId: number | null;
  isShared: boolean;
}

export function parseManifestGid(raw: unknown): string | null {
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(Math.trunc(raw));
  }
  return null;
}

function parsePositiveAppId(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw > 0) return raw;
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const parsed = Number(raw.trim());
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
}

export function extractPublicDepotsWithDlc(
  depotsObj: Record<string, unknown>,
): PublicDepotEntry[] {
  const result: PublicDepotEntry[] = [];
  for (const [depotIdStr, rawDepot] of Object.entries(depotsObj)) {
    if (!/^\d+$/.test(depotIdStr)) continue;
    const node =
      rawDepot && typeof rawDepot === "object"
        ? (rawDepot as Record<string, unknown>)
        : null;
    const publicManifest = (node?.manifests as { public?: unknown } | undefined)
      ?.public;
    const gid =
      publicManifest && typeof publicManifest === "object"
        ? parseManifestGid((publicManifest as { gid?: unknown }).gid)
        : parseManifestGid(publicManifest);
    const dlcAppId = parsePositiveAppId(node?.dlcappid);
    const isShared = node?.depotfromapp !== undefined;
    result.push({
      depotId: Number(depotIdStr),
      manifestId: gid,
      dlcAppId,
      isShared,
    });
  }
  return result.sort((a, b) => a.depotId - b.depotId);
}

export function extractPublicDepots(
  depotsObj: Record<string, unknown>,
): [number, string | null][] {
  return extractPublicDepotsWithDlc(depotsObj)
    .filter((entry) => !entry.isShared)
    .map((entry) => [entry.depotId, entry.manifestId]);
}

export function buildPublicDepotBundle(
  sourceId: string,
  sourceName: string,
  appId: number,
  publicDepots: [number, string | null][],
  keys: Map<number, string>,
  dlcIds: number[],
): ManifestBundle {
  const depots: DepotManifest[] = [];
  for (const [depotId, manifestId] of publicDepots) {
    const decryptionKey = keys.get(depotId);
    if (decryptionKey) {
      depots.push({
        depot_id: depotId,
        manifest_id: manifestId,
        decryption_key: decryptionKey,
        manifest_filename: null,
        manifest_bytes: null,
      });
    }
  }
  if (!depots.length) {
    throw AppError.source(
      `[${sourceName}] No depot keys found for AppID ${appId}`,
    );
  }
  return {
    app_id: appId,
    source_id: sourceId,
    depots,
    dlc_ids: [...new Set(dlcIds)].sort((a, b) => a - b),
    tokens: [],
  };
}
