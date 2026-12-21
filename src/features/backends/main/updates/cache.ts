import type { BackendId, BackendUpdateInfo } from "@shared/types/index.ts";
import { LRUCache } from "lru-cache";

export function createUpdateCache(): LRUCache<BackendId, BackendUpdateInfo> {
  return new LRUCache<BackendId, BackendUpdateInfo>({
    max: 16,
    ttl: 600_000,
  });
}
