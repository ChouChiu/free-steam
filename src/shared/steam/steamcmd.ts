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
  options: { useMirror?: boolean; signal?: AbortSignal } = {},
): Promise<SteamcmdAppInfo | null> {
  const targetEndpoints = options.useMirror
    ? STEAMCMD_ENDPOINTS
    : STEAMCMD_ENDPOINTS.slice(0, 1);

  for (const baseUrl of targetEndpoints) {
    try {
      const response = await http.request(`${baseUrl}/${appId}`, config, {
        signal: options.signal,
      });
      if (!response.ok) {
        await drainResponse(response);
        continue;
      }
      return parseSteamcmdAppInfo(appId, await response.json());
    } catch {
      if (options.signal?.aborted) return null;
    }
  }
  return null;
}
