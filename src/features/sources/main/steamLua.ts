import { AppError } from "@shared/main/error.ts";
import { luaTextToBundle, type ManifestBundle } from "@shared/main/manifest.ts";
import {
  drainResponse,
  fetchWithGithubFallback,
  type HttpClientPool,
} from "@shared/main/net.ts";
import { fetchSteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import { buildSourceHeaders } from "./httpApi.ts";
import { buildPublicDepotBundle, extractPublicDepots } from "./publicDepots.ts";

const LUA_MAP_TTL_MS = 86_400_000;
const VALID_KEY_RE = /^[0-9a-f]{64}$/;

export interface SteamLuaMap {
  apps: Record<string, number>;
  folders: string[];
}

const mapCache = new Map<string, { map: SteamLuaMap; fetchedAt: number }>();
const mapInFlight = new Map<string, Promise<SteamLuaMap>>();

export function clearSteamLuaCaches(): void {
  mapCache.clear();
  mapInFlight.clear();
}

export function parseSteamLuaMap(raw: unknown): SteamLuaMap | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as { a?: unknown; f?: unknown };
  if (!Array.isArray(record.f)) return null;
  const folders = record.f.filter(
    (folder): folder is string =>
      typeof folder === "string" && folder.length > 0,
  );
  if (folders.length !== record.f.length) return null;
  if (!record.a || typeof record.a !== "object" || Array.isArray(record.a)) {
    return null;
  }
  const apps: Record<string, number> = {};
  for (const [appId, rawIndex] of Object.entries(
    record.a as Record<string, unknown>,
  )) {
    if (!/^\d+$/.test(appId)) continue;
    if (typeof rawIndex !== "number" || !Number.isInteger(rawIndex)) continue;
    if (rawIndex < 0 || rawIndex >= folders.length) continue;
    apps[appId] = rawIndex;
  }
  return { apps, folders };
}

export function lookupSteamLuaFolder(
  map: SteamLuaMap,
  appId: number,
): string | null {
  const index = map.apps[String(appId)];
  return index === undefined ? null : (map.folders[index] ?? null);
}

export function extractSteamLuaKeys(luaText: string): Map<number, string> {
  const keys = new Map<number, string>();
  const bundle = luaTextToBundle(0, "key_lua", luaText, 0);
  if (!bundle) return keys;
  for (const depot of bundle.depots) {
    const key = depot.decryption_key?.trim().toLowerCase();
    if (key && VALID_KEY_RE.test(key)) keys.set(depot.depot_id, key);
  }
  return keys;
}

async function fetchSteamLuaMap(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
  signal?: AbortSignal,
): Promise<SteamLuaMap> {
  const target = source.index_url?.trim();
  if (!target) {
    throw AppError.source(`[${source.name}] Missing KeySteam Lua index URL`);
  }
  const cached = mapCache.get(target);
  if (cached && Date.now() - cached.fetchedAt < LUA_MAP_TTL_MS) {
    return cached.map;
  }
  const existing = mapInFlight.get(target);
  if (existing) return existing;
  const task = (async () => {
    try {
      const response = await fetchWithGithubFallback(http, target, config, {
        headers: buildSourceHeaders(source),
        signal,
      });
      if (!response.ok) {
        await drainResponse(response);
        throw AppError.source(
          `[${source.name}] Lua index HTTP ${response.status}`,
        );
      }
      const map = parseSteamLuaMap(await response.json());
      if (!map) {
        throw AppError.source(`[${source.name}] Invalid KeySteam Lua index`);
      }
      mapCache.set(target, { map, fetchedAt: Date.now() });
      return map;
    } catch (error) {
      if (cached) return cached.map;
      throw error;
    }
  })().finally(() => mapInFlight.delete(target));
  mapInFlight.set(target, task);
  return task;
}

async function fetchSteamLuaText(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<string> {
  const map = await fetchSteamLuaMap(http, source, config, signal);
  const folder = lookupSteamLuaFolder(map, appId);
  if (!folder) {
    throw AppError.source(
      `[${source.name}] AppID ${appId} is not present in the KeySteam Lua index`,
    );
  }
  const url = source.repo_or_url
    .replaceAll("{folder}", folder)
    .replaceAll("{appid}", String(appId));
  const response = await fetchWithGithubFallback(http, url, config, {
    headers: buildSourceHeaders(source),
    signal,
  });
  if (!response.ok) {
    await drainResponse(response);
    throw AppError.source(`[${source.name}] Lua HTTP ${response.status}`);
  }
  return response.text();
}

export async function fetchKeysViaKeyLua(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<Map<number, string>> {
  const luaText = await fetchSteamLuaText(http, source, config, appId, signal);
  return extractSteamLuaKeys(luaText);
}

export async function fetchViaKeyLua(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const [luaText, appInfo] = await Promise.all([
    fetchSteamLuaText(http, source, config, appId, signal),
    fetchSteamcmdAppInfo(http, config, appId, { useMirror: true, signal }),
  ]);
  if (!appInfo) {
    throw AppError.source(
      `[${source.name}] Failed to fetch SteamCMD info for AppID ${appId}`,
    );
  }
  const keys = extractSteamLuaKeys(luaText);
  if (!keys.size) {
    throw AppError.source(
      `[${source.name}] No depot keys found in KeySteam Lua for AppID ${appId}`,
    );
  }
  const publicDepots = extractPublicDepots(appInfo.depots);
  if (!publicDepots.length) {
    throw AppError.source(
      `[${source.name}] SteamCMD returned no depots for AppID ${appId}`,
    );
  }
  return buildPublicDepotBundle(
    source.id,
    source.name,
    appId,
    publicDepots,
    keys,
    appInfo.dlc_ids,
  );
}
