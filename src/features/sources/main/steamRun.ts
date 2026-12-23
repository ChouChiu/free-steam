import { AppError } from "@shared/main/error.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import {
  drainResponse,
  fetchWithGithubFallback,
  type HttpClientPool,
} from "@shared/main/net.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import { buildSourceHeaders } from "./httpApi.ts";
import { resolveKeysFromPools } from "./keyPool.ts";
import { buildPublicDepotBundle } from "./publicDepots.ts";
import type { SourcesRepo } from "./repo.ts";

export type SteamRunDepot = [number, string | null];

function readDepotId(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw > 0) return raw;
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    const value = Number(raw.trim());
    return Number.isSafeInteger(value) && value > 0 ? value : null;
  }
  return null;
}

function readManifestId(raw: unknown): string | null {
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) return raw.trim();
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0) {
    return String(raw);
  }
  return null;
}

export function parseSteamRunDepotIndex(payload: unknown): SteamRunDepot[] {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return [];
  }
  const depotsRaw = (payload as { depots?: unknown }).depots;
  if (!Array.isArray(depotsRaw)) return [];
  const byDepotId = new Map<number, string | null>();
  for (const item of depotsRaw) {
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const entry = item as Record<string, unknown>;
    const depotId = readDepotId(
      entry.depotid ?? entry.depot_id ?? entry.depotId,
    );
    if (depotId === null) continue;
    const manifestId = readManifestId(
      entry.manifestid ?? entry.manifest_id ?? entry.manifestId,
    );
    if (!byDepotId.has(depotId) || manifestId) {
      byDepotId.set(depotId, manifestId);
    }
  }
  return [...byDepotId.entries()].sort((a, b) => a[0] - b[0]);
}

export async function fetchViaDepotIndex(
  http: HttpClientPool,
  repo: SourcesRepo,
  source: SourceConfig,
  config: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const url = source.repo_or_url
    .replaceAll("{appid}", String(appId))
    .replaceAll("{apikey}", encodeURIComponent(source.api_key?.trim() ?? ""));
  const response = await fetchWithGithubFallback(http, url, config, {
    headers: buildSourceHeaders(source),
    signal,
  });
  if (!response.ok) {
    await drainResponse(response);
    throw AppError.source(`[${source.name}] HTTP ${response.status}`);
  }
  const depots = parseSteamRunDepotIndex(await response.json());
  if (!depots.length) {
    throw AppError.source(
      `[${source.name}] Depot index returned no depots for AppID ${appId}`,
    );
  }
  const keys = await resolveKeysFromPools(
    http,
    repo,
    config,
    depots.map(([depotId]) => depotId),
    appId,
    signal,
  );
  if (!keys.size) {
    throw AppError.source(
      `[${source.name}] No depot keys found in configured key sources for AppID ${appId}`,
    );
  }
  return buildPublicDepotBundle(
    source.id,
    source.name,
    appId,
    depots,
    keys,
    [],
  );
}
