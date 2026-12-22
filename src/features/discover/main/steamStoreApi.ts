import { createLimiter } from "@shared/main/concurrency.ts";
import { drainResponse, type HttpClientPool } from "@shared/main/net.ts";
import { steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import { fetchSteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type {
  AppConfig,
  CachedDlc,
  FeaturedGameItem,
  Language,
  StoreGameDetail,
} from "@shared/types/index.ts";

export const DLC_RESOLVE_COOLDOWN_MS = 12 * 3_600_000;
const dlcResolveCooldown = new Map<number, number>();

export const steamLocaleParams = (language: Language): [string, string] =>
  language === "en-us" ? ["english", "US"] : ["schinese", "CN"];

export const isDlcResolveCooledDown = (appId: number) =>
  Date.now() - (dlcResolveCooldown.get(appId) ?? 0) >= DLC_RESOLVE_COOLDOWN_MS;

const isPlaceholderDlc = (dlc: CachedDlc) =>
  !dlc.name.trim() || dlc.name.trim() === `DLC ${dlc.app_id}`;

function parseFiniteInt(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.trunc(raw);
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  return null;
}

export const FEATURED_QUERY_SPECS: [number, Record<string, unknown>][] = [
  [10, { released_only: true }],
  [12, { released_only: true }],
  [
    10,
    {
      released_only: true,
      price_filters: {
        only_discounted: true,
        min_discount_percent: 1,
        exclude_free_items: true,
      },
    },
  ],
  [11, { coming_soon_only: true }],
];

export async function resolvePlaceholderDlcNames(
  http: HttpClientPool,
  config: AppConfig,
  appId: number,
  dlcs: CachedDlc[],
  language: Language,
): Promise<boolean> {
  if (!dlcs.some(isPlaceholderDlc)) return false;

  const applyNames = (namesById: Map<number, string>): boolean => {
    let changed = false;
    for (const dlc of dlcs) {
      const resolvedName = isPlaceholderDlc(dlc)
        ? namesById.get(dlc.app_id)
        : undefined;
      if (resolvedName) {
        dlc.name = resolvedName;
        changed = true;
      }
    }
    return changed;
  };

  const fetchDlcNamesFromStore = async (
    steamLang: string,
    countryCode: string,
  ): Promise<Map<number, string>> => {
    const names = new Map<number, string>();
    try {
      const response = await http.request(
        `https://store.steampowered.com/api/dlcforapp/?appid=${appId}&l=${steamLang}&cc=${countryCode}`,
        config,
      );
      if (!response.ok) {
        await drainResponse(response);
        return names;
      }
      const list = ((await response.json()) as { dlc?: unknown })?.dlc;
      if (Array.isArray(list)) {
        for (const item of list as { id?: unknown; name?: unknown }[]) {
          const dlcId = parseFiniteInt(item?.id);
          const name = typeof item?.name === "string" ? item.name.trim() : "";
          if (dlcId && dlcId > 0 && name) names.set(dlcId, name);
        }
      }
    } catch {
      return names;
    }
    return names;
  };

  const [steamLang, countryCode] = steamLocaleParams(language);
  let storeNames = await fetchDlcNamesFromStore(steamLang, countryCode);
  if (!storeNames.size && countryCode !== "US") {
    storeNames = await fetchDlcNamesFromStore("english", "US");
  }
  let changed = applyNames(storeNames);

  const unresolvedIds = dlcs
    .filter(isPlaceholderDlc)
    .map((dlc) => dlc.app_id)
    .slice(0, 24);
  if (unresolvedIds.length) {
    const limit = createLimiter(6);
    const resolvedPairs = await Promise.all(
      unresolvedIds.map((dlcId) =>
        limit(async () => {
          const info = await fetchSteamcmdAppInfo(http, config, dlcId);
          return info?.name ? ([dlcId, info.name] as [number, string]) : null;
        }),
      ),
    );
    const steamcmdNames = new Map(
      resolvedPairs.filter((pair): pair is [number, string] => pair !== null),
    );
    changed = applyNames(steamcmdNames) || changed;
  }

  if (dlcs.some(isPlaceholderDlc)) dlcResolveCooldown.set(appId, Date.now());
  else dlcResolveCooldown.delete(appId);
  return changed;
}

export async function fetchStoreAppDetail(
  http: HttpClientPool,
  config: AppConfig,
  appId: number,
  steamLang: string,
  countryCode: string,
): Promise<StoreGameDetail | null> {
  try {
    const response = await http.request(
      `https://store.steampowered.com/api/appdetails?appids=${appId}&l=${steamLang}&cc=${countryCode}`,
      config,
    );
    if (!response.ok) {
      await drainResponse(response);
      return null;
    }
    const payload = (
      (await response.json()) as Record<
        string,
        {
          success: boolean;
          data?: {
            steam_appid?: number;
            name: string;
            header_image?: string;
            short_description?: string;
            release_date?: { date?: string };
            dlc?: number[];
          };
        }
      >
    )[String(appId)];
    if (!payload?.success || !payload.data) return null;

    const data = payload.data;
    return {
      app_id: data.steam_appid ?? appId,
      name: data.name,
      header_url: data.header_image ?? steamHeaderUrl(appId),
      short_description: data.short_description ?? "",
      release_date: data.release_date?.date ?? "",
      dlcs: (data.dlc ?? []).map((dlcId) => ({
        app_id: dlcId,
        name: `DLC ${dlcId}`,
      })),
    };
  } catch {
    return null;
  }
}

export function parseFeaturedItems(
  json: unknown,
  currency: string,
): FeaturedGameItem[] {
  const rawItems = (json as { response?: { store_items?: unknown } })?.response
    ?.store_items;
  if (!Array.isArray(rawItems)) return [];

  const seenIds = new Set<number>();
  const items: FeaturedGameItem[] = [];

  for (const raw of rawItems as Record<string, unknown>[]) {
    if (!raw || typeof raw !== "object") continue;
    const appId = parseFiniteInt(raw.appid ?? raw.id);
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!appId || appId <= 0 || !name || seenIds.has(appId)) continue;
    seenIds.add(appId);

    const assets = raw.assets as Record<string, unknown> | undefined;
    const assetFormat =
      typeof assets?.asset_url_format === "string"
        ? assets.asset_url_format
        : null;
    const assetFilename = [assets?.header, assets?.main_capsule].find(
      (candidate): candidate is string =>
        typeof candidate === "string" && candidate.trim().length > 0,
    );
    const purchase = raw.best_purchase_option as
      | Record<string, unknown>
      | undefined;
    const finalPrice =
      parseFiniteInt(purchase?.final_price_in_cents) ??
      (raw.is_free === true ? 0 : null);

    items.push({
      app_id: appId,
      name,
      header_url:
        assetFormat && assetFilename
          ? `https://shared.cloudflare.steamstatic.com/store_item_assets/${assetFormat.replace(
              // biome-ignore lint/suspicious/noTemplateCurlyInString: Steam IStoreQueryService literally uses ${FILENAME} as a placeholder token
              "${FILENAME}",
              assetFilename.trim(),
            )}`
          : steamHeaderUrl(appId),
      discount_percent: Math.max(
        0,
        Math.min(100, parseFiniteInt(purchase?.discount_pct) ?? 0),
      ),
      original_price: parseFiniteInt(purchase?.original_price_in_cents),
      final_price: finalPrice,
      currency: finalPrice !== null ? currency : null,
    });
  }

  return items;
}
