import { drainResponse, type HttpClientPool } from "@shared/main/net.ts";
import { fetchSteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type { CachedDlc, Language } from "@shared/types/index.ts";
import pLimit from "p-limit";

const MAX_STEAMCMD_DLC_LOOKUPS = 24;
const STEAMCMD_CONCURRENCY = 6;

export function steamLangParams(lang: Language): [string, string] {
  return lang === "en-us" ? ["english", "US"] : ["schinese", "CN"];
}

export function isPlaceholderDlcName(dlc: CachedDlc): boolean {
  const trimmed = dlc.name.trim();
  return !trimmed || trimmed === `DLC ${dlc.app_id}`;
}

export function parseDlcForAppNames(json: unknown): Map<number, string> {
  const map = new Map<number, string>();
  const items = (json as { dlc?: unknown })?.dlc;
  if (!Array.isArray(items)) return map;

  for (const item of items) {
    if (!item || typeof item !== "object") continue;
    const obj = item as { id?: unknown; name?: unknown };
    const id =
      typeof obj.id === "number" && Number.isInteger(obj.id) && obj.id > 0
        ? obj.id
        : typeof obj.id === "string" && /^\d+$/.test(obj.id.trim())
          ? Number(obj.id.trim())
          : null;
    const name = typeof obj.name === "string" ? obj.name.trim() : "";
    if (id !== null && name) {
      map.set(id, name);
    }
  }
  return map;
}

async function trySteamDlcForApp(
  http: HttpClientPool,
  cfg: import("@shared/types/index.ts").AppConfig,
  appId: number,
  l: string,
  cc: string,
): Promise<Map<number, string>> {
  const fetchOne = async (
    langParam: string,
    country: string,
  ): Promise<Map<number, string>> => {
    try {
      const url = `https://store.steampowered.com/api/dlcforapp/?appid=${appId}&l=${langParam}&cc=${country}`;
      const resp = await http.request(url, cfg);
      if (!resp.ok) {
        await drainResponse(resp);
        return new Map();
      }
      const json = await resp.json();
      return parseDlcForAppNames(json);
    } catch {
      return new Map();
    }
  };

  const names = await fetchOne(l, cc);
  if (names.size === 0 && cc !== "US") {
    return fetchOne("english", "US");
  }
  return names;
}

async function fetchSingleDlcNameSteamcmd(
  http: HttpClientPool,
  cfg: import("@shared/types/index.ts").AppConfig,
  dlcId: number,
): Promise<string | null> {
  const info = await fetchSteamcmdAppInfo(http, cfg, dlcId);
  return info?.name || null;
}

export async function resolveDlcNames(
  http: HttpClientPool,
  cfg: import("@shared/types/index.ts").AppConfig,
  appId: number,
  dlcs: CachedDlc[],
  lang: Language,
): Promise<boolean> {
  if (!dlcs.some(isPlaceholderDlcName)) return false;

  const [l, cc] = steamLangParams(lang);
  let updated = false;

  const storeNames = await trySteamDlcForApp(http, cfg, appId, l, cc);
  if (storeNames.size > 0) {
    for (const dlc of dlcs) {
      if (isPlaceholderDlcName(dlc)) {
        const name = storeNames.get(dlc.app_id);
        if (name) {
          dlc.name = name;
          updated = true;
        }
      }
    }
  }

  const remainingIds = dlcs
    .filter(isPlaceholderDlcName)
    .map((d) => d.app_id)
    .slice(0, MAX_STEAMCMD_DLC_LOOKUPS);

  if (remainingIds.length > 0) {
    const limit = pLimit(STEAMCMD_CONCURRENCY);
    const resolved = await Promise.all(
      remainingIds.map((dlcId) =>
        limit(async (): Promise<[number, string] | null> => {
          const name = await fetchSingleDlcNameSteamcmd(http, cfg, dlcId);
          return name ? [dlcId, name] : null;
        }),
      ),
    );
    const resolvedMap = new Map<number, string>();
    for (const entry of resolved) {
      if (entry) resolvedMap.set(entry[0], entry[1]);
    }
    for (const dlc of dlcs) {
      if (isPlaceholderDlcName(dlc)) {
        const name = resolvedMap.get(dlc.app_id);
        if (name) {
          dlc.name = name;
          updated = true;
        }
      }
    }
  }

  return updated;
}
