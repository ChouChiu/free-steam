import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { appIdSchema, searchQuerySchema } from "@shared/ipc/schemas.ts";
import { AppDatabase } from "@shared/main/db.ts";
import { AppError } from "@shared/main/error.ts";
import { drainResponse, type HttpClientPool } from "@shared/main/net.ts";
import { extractSmartAppId, steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import { fetchSteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type {
  AppConfig,
  CachedDlc,
  FeaturedFeed,
  FeaturedGameItem,
  Language,
  StoreGameDetail,
  StoreGameSummary,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";
import { LRUCache } from "lru-cache";
import pLimit from "p-limit";

const DLC_RESOLVE_COOLDOWN_MS = 12 * 3_600_000;
const dlcResolveCooldown = new Map<number, number>();

const steamLocaleParams = (language: Language): [string, string] =>
  language === "en-us" ? ["english", "US"] : ["schinese", "CN"];

const isPlaceholderDlc = (dlc: CachedDlc) =>
  !dlc.name.trim() || dlc.name.trim() === `DLC ${dlc.app_id}`;

function parseFiniteInt(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isFinite(raw)) return Math.trunc(raw);
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  return null;
}

const FEATURED_QUERY_SPECS: [number, Record<string, unknown>][] = [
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

async function resolvePlaceholderDlcNames(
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
    } catch {}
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
    const limit = pLimit(6);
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

async function fetchStoreAppDetail(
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

function parseFeaturedItems(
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

export class DiscoverService {
  private readonly searchCache = new LRUCache<string, StoreGameSummary[]>({
    max: 64,
    ttl: 300_000,
  });
  private readonly featuredCache = new LRUCache<string, FeaturedFeed>({
    max: 4,
    ttl: 900_000,
  });
  private readonly inFlight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly http: HttpClientPool,
    private readonly db: AppDatabase,
  ) {}

  clearCaches(): void {
    this.searchCache.clear();
    this.featuredCache.clear();
  }

  private coalesce<T>(
    key: string,
    loader: () => Promise<T>,
    cache?: LRUCache<string, T & object>,
  ): Promise<T> {
    const cached = cache?.get(key);
    if (cached) return Promise.resolve(cached);
    const existing = this.inFlight.get(key) as Promise<T> | undefined;
    if (existing) return existing;

    const task = loader()
      .then((result) => {
        cache?.set(key, result as T & object);
        return result;
      })
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, task);
    return task;
  }

  search(
    config: Readonly<AppConfig>,
    rawQuery: string,
  ): Promise<StoreGameSummary[]> {
    const query = rawQuery.trim();
    if (!query) return Promise.resolve([]);

    return this.coalesce(
      `s:${config.language}:${query.toLowerCase()}`,
      async () => {
        const directAppId = extractSmartAppId(query);
        if (directAppId !== null) {
          return [
            {
              app_id: directAppId,
              name: `App ${directAppId}`,
              header_url: steamHeaderUrl(directAppId),
            },
          ];
        }

        const [steamLang, countryCode] = steamLocaleParams(config.language);
        const response = await this.http.request(
          `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(query)}&l=${steamLang}&cc=${countryCode}`,
          config,
        );
        if (!response.ok) {
          await drainResponse(response);
          throw AppError.source(`Steam store search HTTP ${response.status}`);
        }
        const { items = [] } = (await response.json()) as {
          items?: { id: number; name: string; tiny_image?: string }[];
        };
        return items.map((item) => ({
          app_id: item.id,
          name: item.name,
          header_url: item.tiny_image ?? steamHeaderUrl(item.id),
        }));
      },
      this.searchCache,
    );
  }

  featured(config: Readonly<AppConfig>): Promise<FeaturedFeed> {
    return this.coalesce(
      `f:${config.language}`,
      async () => {
        const [steamLang, countryCode] = steamLocaleParams(config.language);
        const currency = countryCode === "CN" ? "CNY" : "USD";
        const [top_sellers, new_releases, specials, coming_soon] =
          await Promise.all(
            FEATURED_QUERY_SPECS.map(async ([sort, filters]) => {
              try {
                const inputJson = JSON.stringify({
                  query: {
                    start: 0,
                    count: 48,
                    sort,
                    filters: {
                      ...filters,
                      type_filters: { include_games: true },
                    },
                  },
                  context: {
                    language: steamLang,
                    country_code: countryCode,
                    steam_realm: 1,
                  },
                  data_request: {
                    include_assets: true,
                    include_basic_info: true,
                  },
                });
                const response = await this.http.request(
                  `https://api.steampowered.com/IStoreQueryService/Query/v1/?input_json=${encodeURIComponent(inputJson)}`,
                  config,
                );
                if (!response.ok) {
                  await drainResponse(response);
                  return [];
                }
                return parseFeaturedItems(await response.json(), currency);
              } catch {
                return [];
              }
            }),
          );

        if (
          !top_sellers.length &&
          !new_releases.length &&
          !specials.length &&
          !coming_soon.length
        ) {
          throw AppError.source("Steam IStoreQueryService returned empty feed");
        }
        return { top_sellers, new_releases, specials, coming_soon };
      },
      this.featuredCache,
    );
  }

  detail(
    config: Readonly<AppConfig>,
    appId: number,
    forceRefresh: boolean,
  ): Promise<StoreGameDetail> {
    return this.coalesce(
      `d:${config.language}:${appId}:${forceRefresh ? 1 : 0}`,
      async () => {
        const cfg = config as AppConfig;
        if (!forceRefresh) {
          const cached = this.db.getMetadata(appId);
          if (cached) {
            const cooldownElapsed =
              Date.now() - (dlcResolveCooldown.get(appId) ?? 0) >=
              DLC_RESOLVE_COOLDOWN_MS;
            if (
              cooldownElapsed &&
              (await resolvePlaceholderDlcNames(
                this.http,
                cfg,
                cached.app_id,
                cached.dlcs,
                cfg.language,
              ))
            ) {
              this.db.upsertMetadata({
                ...cached,
                updated_at: AppDatabase.nowTs(),
              });
            }
            const { updated_at: _updatedAt, ...detail } = cached;
            return detail;
          }
        }

        const [steamLang, countryCode] = steamLocaleParams(cfg.language);
        let detail =
          (await fetchStoreAppDetail(
            this.http,
            cfg,
            appId,
            steamLang,
            countryCode,
          )) ??
          (countryCode !== "US"
            ? await fetchStoreAppDetail(this.http, cfg, appId, "english", "US")
            : null);

        if (!detail) {
          const info = await fetchSteamcmdAppInfo(this.http, cfg, appId, {
            useMirror: true,
          });
          if (info?.name) {
            detail = {
              app_id: info.app_id,
              name: info.name,
              header_url: steamHeaderUrl(info.app_id),
              short_description: "",
              release_date: "",
              dlcs: info.dlc_ids.map((dlcId) => ({
                app_id: dlcId,
                name: `DLC ${dlcId}`,
              })),
            };
          }
        }

        if (!detail) {
          throw AppError.source(
            `Steam Store and steamcmd have no data for AppID ${appId}`,
          );
        }

        await resolvePlaceholderDlcNames(
          this.http,
          cfg,
          detail.app_id,
          detail.dlcs,
          cfg.language,
        );
        this.db.upsertMetadata({ ...detail, updated_at: AppDatabase.nowTs() });
        return detail;
      },
    );
  }
}

export interface DiscoverIpcDeps {
  discoverService: DiscoverService;
  db: AppDatabase;
  configRef: () => Readonly<AppConfig>;
}

export function registerDiscoverIpc(deps: DiscoverIpcDeps): void {
  const channels = IPC_CHANNELS.discover;
  ipcMain.handle(channels.searchStore, (_event, rawQuery: unknown) =>
    deps.discoverService.search(
      deps.configRef(),
      searchQuerySchema.parse(rawQuery),
    ),
  );
  ipcMain.handle(
    channels.getGameDetail,
    (_event, rawAppId: unknown, forceRefresh = false) =>
      deps.discoverService.detail(
        deps.configRef(),
        appIdSchema.parse(rawAppId),
        Boolean(forceRefresh),
      ),
  );
  ipcMain.handle(channels.getFeaturedFeed, () =>
    deps.discoverService.featured(deps.configRef()),
  );
  ipcMain.handle(channels.listSearchHistory, () =>
    deps.db.listSearchHistory(12),
  );
  ipcMain.handle(channels.addSearchHistory, (_event, rawQuery: unknown) => {
    deps.db.recordSearchHistory(searchQuerySchema.parse(rawQuery));
    return deps.db.listSearchHistory(12);
  });
  ipcMain.handle(channels.clearSearchHistory, () => {
    deps.db.clearSearchHistory();
    return [];
  });
}
