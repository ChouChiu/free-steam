import endpoints from "../main/endpoints.json";
import { drainResponse, type HttpClientPool } from "../main/net.ts";
import type { AppConfig } from "../types/index.ts";

export interface SteamcmdAppInfo {
  app_id: number;
  name: string;
  dlc_ids: number[];
  depots: Record<string, unknown>;
}

const STEAMCMD_ENDPOINTS: readonly string[] = endpoints.steamcmdEndpoints;
const STEAMCMD_SUCCESS_TTL_MS = 600_000;
const STEAMCMD_FAILURE_TTL_MS = 30_000;

interface SteamcmdCacheEntry {
  info: SteamcmdAppInfo | null;
  expiresAt: number;
}

const appInfoCache = new Map<number, SteamcmdCacheEntry>();
const appInfoInFlight = new Map<number, Promise<SteamcmdAppInfo | null>>();

export function clearSteamcmdCache(): void {
  appInfoCache.clear();
  appInfoInFlight.clear();
}

export function parseDlcCsv(raw: unknown): number[] {
  if (typeof raw !== "string") return [];
  return raw
    .split(",")
    .map((part) => part.trim())
    .filter((part) => /^\d+$/.test(part))
    .map(Number)
    .filter((id) => id > 0);
}

export function parseSteamcmdAppInfo(
  appId: number,
  json: unknown,
): SteamcmdAppInfo | null {
  const dataMap = (json as { data?: Record<string, unknown> } | null)?.data;
  const appNode =
    dataMap && typeof dataMap === "object"
      ? (dataMap[String(appId)] as Record<string, unknown> | undefined)
      : undefined;
  if (!appNode || typeof appNode !== "object") return null;

  const common = (appNode.common ?? {}) as Record<string, unknown>;
  const extended = (appNode.extended ?? {}) as Record<string, unknown>;
  return {
    app_id: appId,
    name: typeof common.name === "string" ? common.name.trim() : "",
    dlc_ids: parseDlcCsv(extended.listofdlc).filter((id) => id !== appId),
    depots: (appNode.depots ?? {}) as Record<string, unknown>,
  };
}

export async function fetchSteamcmdAppInfo(
  http: HttpClientPool,
  config: AppConfig,
  appId: number,
  options: { useMirror?: boolean; signal?: AbortSignal; force?: boolean } = {},
): Promise<SteamcmdAppInfo | null> {
  if (!options.force) {
    const cached = appInfoCache.get(appId);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.info;
    }
    const existing = appInfoInFlight.get(appId);
    if (existing) return existing;
  }

  const targetEndpoints = options.useMirror
    ? STEAMCMD_ENDPOINTS
    : STEAMCMD_ENDPOINTS.slice(0, 1);

  const task = (async () => {
    for (const baseUrl of targetEndpoints) {
      try {
        const response = await http.request(`${baseUrl}/${appId}`, config, {
          signal: options.signal,
        });
        if (!response.ok) {
          await drainResponse(response);
          continue;
        }
        const parsed = parseSteamcmdAppInfo(appId, await response.json());
        if (parsed) {
          appInfoCache.set(appId, {
            info: parsed,
            expiresAt: Date.now() + STEAMCMD_SUCCESS_TTL_MS,
          });
          return parsed;
        }
      } catch {
        if (options.signal?.aborted) return null;
      }
    }
    if (!options.signal?.aborted) {
      appInfoCache.set(appId, {
        info: null,
        expiresAt: Date.now() + STEAMCMD_FAILURE_TTL_MS,
      });
    }
    return null;
  })().finally(() => {
    if (appInfoInFlight.get(appId) === task) {
      appInfoInFlight.delete(appId);
    }
  });

  if (!options.force) {
    appInfoInFlight.set(appId, task);
  }
  return task;
}
