import type { AppDatabase } from "@shared/main/db.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type {
  AppConfig,
  FeaturedFeed,
  StoreGameDetail,
  StoreGameSummary,
} from "@shared/types/index.ts";
import type { DiscoverCaches } from "./cache.ts";
import { fetchAppDetail, fetchFeaturedFeed, searchStore } from "./storeApi.ts";

/**
 * In-flight request coalescing service so concurrent searches, featured feed
 * loads, or detail prefetches share a single network round-trip.
 */
export class DiscoverService {
  private readonly inflightSearch = new Map<
    string,
    Promise<StoreGameSummary[]>
  >();
  private readonly inflightFeatured = new Map<string, Promise<FeaturedFeed>>();
  private readonly inflightDetail = new Map<string, Promise<StoreGameDetail>>();

  constructor(
    private readonly http: HttpClientPool,
    private readonly db: AppDatabase,
    private readonly caches: DiscoverCaches,
  ) {}

  async search(
    cfg: Readonly<AppConfig>,
    query: string,
  ): Promise<StoreGameSummary[]> {
    const trimmed = query.trim();
    if (!trimmed) return [];

    const cacheKey = `${cfg.language}:${trimmed.toLowerCase()}`;
    const cached = this.caches.search.get(cacheKey);
    if (cached) return cached;

    const existing = this.inflightSearch.get(cacheKey);
    if (existing) return existing;

    const task = searchStore(this.http, cfg as AppConfig, trimmed, cfg.language)
      .then((results) => {
        this.caches.search.set(cacheKey, results);
        return results;
      })
      .finally(() => {
        this.inflightSearch.delete(cacheKey);
      });

    this.inflightSearch.set(cacheKey, task);
    return task;
  }

  async featured(cfg: Readonly<AppConfig>): Promise<FeaturedFeed> {
    const key = cfg.language;
    const cached = this.caches.featured.get(key);
    if (cached) return cached;

    const existing = this.inflightFeatured.get(key);
    if (existing) return existing;

    const task = fetchFeaturedFeed(this.http, cfg as AppConfig, cfg.language)
      .then((feed) => {
        this.caches.featured.set(key, feed);
        return feed;
      })
      .finally(() => {
        this.inflightFeatured.delete(key);
      });

    this.inflightFeatured.set(key, task);
    return task;
  }

  async detail(
    cfg: Readonly<AppConfig>,
    appId: number,
    forceRefresh: boolean,
  ): Promise<StoreGameDetail> {
    const key = `${cfg.language}:${appId}:${forceRefresh ? "1" : "0"}`;
    const existing = this.inflightDetail.get(key);
    if (existing) return existing;

    const task = fetchAppDetail(
      this.http,
      cfg as AppConfig,
      this.db,
      appId,
      cfg.language,
      forceRefresh,
    ).finally(() => {
      this.inflightDetail.delete(key);
    });

    this.inflightDetail.set(key, task);
    return task;
  }
}
