import { AppDatabase } from "@shared/main/db.ts";
import { AppError } from "@shared/main/error.ts";
import { drainResponse, type HttpClientPool } from "@shared/main/net.ts";
import { extractSmartAppId } from "@shared/steam/smartQuery.ts";
import {
  fetchSteamcmdAppInfo,
  parseSteamcmdAppInfo,
} from "@shared/steam/steamcmd.ts";
import { steamHeaderUrl } from "@shared/steam/urls.ts";
import type {
  AppConfig,
  CachedDlc,
  FeaturedFeed,
  FeaturedGameItem,
  Language,
  StoreGameDetail,
  StoreGameSummary,
} from "@shared/types/index.ts";
import {
  isPlaceholderDlcName,
  resolveDlcNames,
  steamLangParams,
} from "./dlcResolver.ts";

// Cooldown preventing repeated dlcforapp + 24x steamcmd storms for unresolvable DLC names
const DLC_RESOLVE_COOLDOWN_MS = 12 * 60 * 60 * 1000;
const dlcResolveCooldown = new Map<number, number>();

interface StoreSearchResponse {
  items?: Array<{ id: number; name: string; tiny_image?: string }>;
}

interface AppDetailsResponse {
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

export async function searchStore(
  http: HttpClientPool,
  cfg: AppConfig,
  query: string,
  lang: Language,
): Promise<StoreGameSummary[]> {
  const trimmed = query.trim();
  if (!trimmed) return [];

  const smartId = extractSmartAppId(trimmed);
  if (smartId !== null) {
    return [
      {
        app_id: smartId,
        name: `App ${smartId}`,
        header_url: steamHeaderUrl(smartId),
      },
    ];
  }

  const [l, cc] = steamLangParams(lang);
  const url = `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(trimmed)}&l=${l}&cc=${cc}`;
  const resp = await http.request(url, cfg);
  if (!resp.ok) {
    await drainResponse(resp);
    throw AppError.source(`Steam store search HTTP ${resp.status}`);
  }
  const parsed = (await resp.json()) as StoreSearchResponse;
  return (parsed.items ?? []).map((it) => ({
    app_id: it.id,
    name: it.name,
    header_url: it.tiny_image ?? steamHeaderUrl(it.id),
  }));
}

async function trySteamAppDetails(
  http: HttpClientPool,
  cfg: AppConfig,
  appId: number,
  l: string,
  cc: string,
): Promise<StoreGameDetail | null> {
  try {
    const url = `https://store.steampowered.com/api/appdetails?appids=${appId}&l=${l}&cc=${cc}`;
    const resp = await http.request(url, cfg);
    if (!resp.ok) {
      await drainResponse(resp);
      return null;
    }
    const map = (await resp.json()) as Record<string, AppDetailsResponse>;
    const entry = map[String(appId)];
    if (!entry?.success || !entry.data) return null;
    const data = entry.data;
    const dlcs: CachedDlc[] = (data.dlc ?? []).map((id) => ({
      app_id: id,
      name: `DLC ${id}`,
    }));
    return {
      app_id: data.steam_appid ?? appId,
      name: data.name,
      header_url: data.header_image ?? steamHeaderUrl(appId),
      short_description: data.short_description ?? "",
      release_date: data.release_date?.date ?? "",
      dlcs,
    };
  } catch {
    return null;
  }
}

export function parseSteamcmdInfo(
  appId: number,
  json: unknown,
): StoreGameDetail | null {
  const info = parseSteamcmdAppInfo(appId, json);
  if (!info?.name) return null;
  return {
    app_id: info.app_id,
    name: info.name,
    header_url: steamHeaderUrl(info.app_id),
    short_description: "",
    release_date: "",
    dlcs: info.dlc_ids.map((id) => ({ app_id: id, name: `DLC ${id}` })),
  };
}

async function trySteamcmdInfo(
  http: HttpClientPool,
  cfg: AppConfig,
  appId: number,
): Promise<StoreGameDetail | null> {
  const info = await fetchSteamcmdAppInfo(http, cfg, appId, {
    useMirror: true,
  });
  if (!info?.name) return null;
  return {
    app_id: info.app_id,
    name: info.name,
    header_url: steamHeaderUrl(info.app_id),
    short_description: "",
    release_date: "",
    dlcs: info.dlc_ids.map((id) => ({ app_id: id, name: `DLC ${id}` })),
  };
}

export async function fetchAppDetail(
  http: HttpClientPool,
  cfg: AppConfig,
  db: AppDatabase,
  appId: number,
  lang: Language,
  forceRefresh: boolean,
): Promise<StoreGameDetail> {
  if (!forceRefresh) {
    const cached = db.getMetadata(appId);
    if (cached) {
      const lastAttempt = dlcResolveCooldown.get(appId) ?? 0;
      const canRetryDlcs = Date.now() - lastAttempt >= DLC_RESOLVE_COOLDOWN_MS;
      if (canRetryDlcs && cached.dlcs.some(isPlaceholderDlcName)) {
        const updated = await resolveDlcNames(
          http,
          cfg,
          cached.app_id,
          cached.dlcs,
          lang,
        );
        if (cached.dlcs.some(isPlaceholderDlcName)) {
          dlcResolveCooldown.set(appId, Date.now());
        } else {
          dlcResolveCooldown.delete(appId);
        }
        if (updated) {
          cached.updated_at = AppDatabase.nowTs();
          db.upsertMetadata(cached);
        }
      }
      return {
        app_id: cached.app_id,
        name: cached.name,
        header_url: cached.header_url,
        short_description: cached.short_description,
        release_date: cached.release_date,
        dlcs: cached.dlcs,
      };
    }
  }

  const [l, cc] = steamLangParams(lang);
  let detail = await trySteamAppDetails(http, cfg, appId, l, cc);
  if (!detail && cc !== "US") {
    detail = await trySteamAppDetails(http, cfg, appId, "english", "US");
  }
  if (!detail) {
    detail = await trySteamcmdInfo(http, cfg, appId);
  }
  if (!detail) {
    throw AppError.source(
      `Steam Store and steamcmd have no data for AppID ${appId}`,
    );
  }

  await resolveDlcNames(http, cfg, detail.app_id, detail.dlcs, lang);
  if (detail.dlcs.some(isPlaceholderDlcName)) {
    dlcResolveCooldown.set(detail.app_id, Date.now());
  } else {
    dlcResolveCooldown.delete(detail.app_id);
  }

  db.upsertMetadata({
    app_id: detail.app_id,
    name: detail.name,
    header_url: detail.header_url,
    short_description: detail.short_description,
    release_date: detail.release_date,
    dlcs: detail.dlcs,
    updated_at: AppDatabase.nowTs(),
  });

  return detail;
}

function asNumber(v: unknown): number | null {
  if (typeof v === "number" && Number.isFinite(v)) return Math.trunc(v);
  if (typeof v === "string" && /^\d+$/.test(v.trim())) return Number(v.trim());
  return null;
}

export function parseStoreQueryItems(
  json: unknown,
  defaultCurrency: string,
): FeaturedGameItem[] {
  const items = (json as { response?: { store_items?: unknown } })?.response
    ?.store_items;
  if (!Array.isArray(items)) return [];

  const seen = new Set<number>();
  const out: FeaturedGameItem[] = [];
  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const appId = asNumber(item.appid ?? item.id);
    if (appId === null || appId <= 0 || seen.has(appId)) continue;
    const name = typeof item.name === "string" ? item.name.trim() : "";
    if (!name) continue;
    seen.add(appId);

    let headerUrl = steamHeaderUrl(appId);
    const assets = item.assets as Record<string, unknown> | undefined;
    if (assets) {
      const fmt =
        typeof assets.asset_url_format === "string"
          ? assets.asset_url_format
          : null;
      const filename =
        typeof assets.header === "string" && assets.header.trim()
          ? assets.header.trim()
          : typeof assets.main_capsule === "string" &&
              assets.main_capsule.trim()
            ? assets.main_capsule.trim()
            : null;
      if (fmt && filename) {
        const placeholder = "$" + "{FILENAME}";
        headerUrl = `https://shared.cloudflare.steamstatic.com/store_item_assets/${fmt.replace(placeholder, filename)}`;
      }
    }

    const bpo = item.best_purchase_option as
      | Record<string, unknown>
      | undefined;
    const discount = asNumber(bpo?.discount_pct);
    const originalPrice = asNumber(bpo?.original_price_in_cents);
    let finalPrice = asNumber(bpo?.final_price_in_cents);
    if (finalPrice === null && item.is_free === true) {
      finalPrice = 0;
    }

    out.push({
      app_id: appId,
      name,
      header_url: headerUrl,
      discount_percent:
        discount !== null ? Math.max(0, Math.min(100, discount)) : 0,
      original_price: originalPrice,
      final_price: finalPrice,
      currency: finalPrice !== null ? defaultCurrency : null,
    });
  }
  return out;
}

async function fetchStoreQueryCategory(
  http: HttpClientPool,
  cfg: AppConfig,
  query: Record<string, unknown>,
  l: string,
  cc: string,
): Promise<FeaturedGameItem[]> {
  try {
    const inputJson = JSON.stringify({
      query,
      context: { language: l, country_code: cc, steam_realm: 1 },
      data_request: { include_assets: true, include_basic_info: true },
    });
    const url = `https://api.steampowered.com/IStoreQueryService/Query/v1/?input_json=${encodeURIComponent(inputJson)}`;
    const resp = await http.request(url, cfg);
    if (!resp.ok) {
      await drainResponse(resp);
      return [];
    }
    const defaultCurrency = cc === "CN" ? "CNY" : "USD";
    return parseStoreQueryItems(await resp.json(), defaultCurrency);
  } catch {
    return [];
  }
}

export async function fetchFeaturedFeed(
  http: HttpClientPool,
  cfg: AppConfig,
  lang: Language,
): Promise<FeaturedFeed> {
  const [l, cc] = steamLangParams(lang);
  const perCat = 48;

  const [top_sellers, new_releases, specials, coming_soon] = await Promise.all([
    fetchStoreQueryCategory(
      http,
      cfg,
      {
        start: 0,
        count: perCat,
        sort: 10,
        filters: {
          released_only: true,
          type_filters: { include_games: true },
        },
      },
      l,
      cc,
    ),
    fetchStoreQueryCategory(
      http,
      cfg,
      {
        start: 0,
        count: perCat,
        sort: 12,
        filters: {
          released_only: true,
          type_filters: { include_games: true },
        },
      },
      l,
      cc,
    ),
    fetchStoreQueryCategory(
      http,
      cfg,
      {
        start: 0,
        count: perCat,
        sort: 10,
        filters: {
          released_only: true,
          price_filters: {
            only_discounted: true,
            min_discount_percent: 1,
            exclude_free_items: true,
          },
          type_filters: { include_games: true },
        },
      },
      l,
      cc,
    ),
    fetchStoreQueryCategory(
      http,
      cfg,
      {
        start: 0,
        count: perCat,
        sort: 11,
        filters: {
          coming_soon_only: true,
          type_filters: { include_games: true },
        },
      },
      l,
      cc,
    ),
  ]);

  if (
    top_sellers.length === 0 &&
    new_releases.length === 0 &&
    specials.length === 0 &&
    coming_soon.length === 0
  ) {
    throw AppError.source("Steam IStoreQueryService returned empty feed");
  }

  return { top_sellers, new_releases, specials, coming_soon };
}
