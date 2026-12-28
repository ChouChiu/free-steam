import { describe, expect, test } from "bun:test";
import { TtlLruCache } from "./lru.ts";

describe("TtlLruCache", () => {
  test("evicts least recently used items when max is exceeded", () => {
    const cache = new TtlLruCache<string, number>({ max: 2 });
    cache.set("a", 1);
    cache.set("b", 2);
    expect(cache.get("a")).toBe(1);
    cache.set("c", 3);
    expect(cache.has("b")).toBe(false);
    expect(cache.get("a")).toBe(1);
    expect(cache.get("c")).toBe(3);
  });

  test("enforces maxSize with custom sizeCalculation", () => {
    const cache = new TtlLruCache<number, Uint8Array>({
      maxSize: 10,
      sizeCalculation: (buf) => buf.byteLength,
    });
    cache.set(1, new Uint8Array(6));
    cache.set(2, new Uint8Array(6));
    expect(cache.has(1)).toBe(false);
    expect(cache.has(2)).toBe(true);
    cache.set(3, new Uint8Array(12));
    expect(cache.has(3)).toBe(false);
  });

  test("expires items after ttl", async () => {
    const cache = new TtlLruCache<string, string>({ max: 4, ttl: 25 });
    cache.set("k", "v");
    expect(cache.get("k")).toBe("v");
    await new Promise((resolve) => setTimeout(resolve, 40));
    expect(cache.get("k")).toBeUndefined();
    expect(cache.has("k")).toBe(false);
  });

  test("finds expired items after LRU reordering without evicting a fresh item", async () => {
    const cache = new TtlLruCache<string, string>({ max: 2, ttl: 10_000 });
    cache.set("expires-first", "old");
    await new Promise((resolve) => setTimeout(resolve, 5));
    const later = Date.now();
    cache.set("still-fresh", "new");
    expect(cache.get("expires-first")).toBe("old");
    cache.pruneExpired(later + 9_999);
    expect(cache.size).toBe(1);
    expect(cache.get("still-fresh")).toBe("new");
  });
});
