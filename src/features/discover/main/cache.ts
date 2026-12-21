import type {
  FeaturedFeed,
  Language,
  StoreGameSummary,
} from "@shared/types/index.ts";
import { LRUCache } from "lru-cache";

export class DiscoverCaches {
  readonly featured = new LRUCache<Language, FeaturedFeed>({
    max: 4,
    ttl: 600_000,
  });

  readonly search = new LRUCache<string, StoreGameSummary[]>({
    max: 64,
    ttl: 180_000,
  });

  clear(): void {
    this.featured.clear();
    this.search.clear();
  }
}
