import { drainResponse, type HttpClientPool } from "../main/net.ts";
import type { AppConfig, CachedDlc } from "../types/index.ts";

export interface SteamcmdAppInfo {
  app_id: number;
  name: string;
  dlc_ids: number[];
  depots: Record<string, unknown>;
}

const STEAMCMD_ENDPOINTS = [
  "https://api.steamcmd.net/v1/info",
  "https://steam.ddxnb.cn/v1/info",
] as const;

export function parseDlcCsv(csv: unknown): number[] {
  if (typeof csv !== "string" || !csv.trim()) return [];
  const out: number[] = [];
  for (const raw of csv.split(",")) {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const id = Number(trimmed);
      if (id > 0) out.push(id);
    }
  }
  return out;
}

export function parseSteamcmdAppObject(
  appId: number,
  json: unknown,
): Record<string, unknown> | null {
  if (!json || typeof json !== "object") return null;
  const data = (json as { data?: Record<string, unknown> }).data;
  if (!data || typeof data !== "object") return null;
  const node = data[String(appId)];
  return node && typeof node === "object"
    ? (node as Record<string, unknown>)
    : null;
}

export function parseSteamcmdAppInfo(
  appId: number,
  json: unknown,
): SteamcmdAppInfo | null {
  const node = parseSteamcmdAppObject(appId, json);
  if (!node) return null;
  const common = (node.common ?? {}) as Record<string, unknown>;
  const extended = (node.extended ?? {}) as Record<string, unknown>;
  const depots = (node.depots ?? {}) as Record<string, unknown>;
  const name = typeof common.name === "string" ? common.name.trim() : "";
  const dlcIds = parseDlcCsv(extended.listofdlc).filter((id) => id !== appId);
  return { app_id: appId, name, dlc_ids: dlcIds, depots };
}

export async function fetchSteamcmdRaw(
  http: HttpClientPool,
  cfg: AppConfig,
  appId: number,
  options: { useMirror?: boolean; signal?: AbortSignal } = {},
): Promise<unknown | null> {
  const endpoints = options.useMirror
    ? STEAMCMD_ENDPOINTS
    : [STEAMCMD_ENDPOINTS[0]];
  for (const base of endpoints) {
    try {
      const resp = await http.request(`${base}/${appId}`, cfg, {
        signal: options.signal,
      });
      if (!resp.ok) {
        await drainResponse(resp);
        continue;
      }
      return await resp.json();
    } catch {
      if (options.signal?.aborted) return null;
    }
  }
  return null;
}

export async function fetchSteamcmdAppInfo(
  http: HttpClientPool,
  cfg: AppConfig,
  appId: number,
  options: { useMirror?: boolean; signal?: AbortSignal } = {},
): Promise<SteamcmdAppInfo | null> {
  const raw = await fetchSteamcmdRaw(http, cfg, appId, options);
  return raw ? parseSteamcmdAppInfo(appId, raw) : null;
}

export function toCachedDlc(id: number, name?: string | null): CachedDlc {
  return { app_id: id, name: name?.trim() || `DLC ${id}` };
}
