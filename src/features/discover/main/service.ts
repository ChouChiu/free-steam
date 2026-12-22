import { AppError } from "@shared/main/error.ts";
import { drainResponse, type HttpClientPool } from "@shared/main/net.ts";
import { SqliteConnection } from "@shared/main/sqlite.ts";
import { extractSmartAppId, steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import { fetchSteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type {
  AppConfig,
  FeaturedFeed,
  StoreGameDetail,
  StoreGameSummary,
} from "@shared/types/index.ts";
import { LRUCache } from "lru-cache";
import type { DiscoverRepo } from "./repo.ts";
import {
  FEATURED_QUERY_SPECS,
  fetchStoreAppDetail,
  isDlcResolveCooledDown,
  parseFeaturedItems,
  resolvePlaceholderDlcNames,
  steamLocaleParams,
} from "./steamStoreApi.ts";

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
    private readonly repo: DiscoverRepo,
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
          const cached = this.repo.getMetadata(appId);
          if (cached) {
            if (
              isDlcResolveCooledDown(appId) &&
              (await resolvePlaceholderDlcNames(
                this.http,
                cfg,
                cached.app_id,
                cached.dlcs,
                cfg.language,
              ))
            ) {
              this.repo.upsertMetadata({
                ...cached,
                updated_at: SqliteConnection.nowTs(),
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
        this.repo.upsertMetadata({
          ...detail,
          updated_at: SqliteConnection.nowTs(),
        });
        return detail;
      },
    );
  }
}
