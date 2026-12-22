import { describe, expect, test } from "bun:test";
import { TtlLruCache } from "./lru.ts";

describe("TtlLruCache", () => {
  test("evicts least recently used items when max is exceeded", () => {
    const cache = new TtlLruCache<string, number>({ max: 2 });
    cache.set("a", 1);
    cache.set("b", 2);
    expect(cache.get("a")).toBe(1); // refreshes "a"
    cache.set("c", 3); // evicts "b"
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
    cache.set(2, new Uint8Array(6)); // evicts 1
    expect(cache.has(1)).toBe(false);
    expect(cache.has(2)).toBe(true);
    cache.set(3, new Uint8Array(12)); // exceeds maxSize, ignored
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
});
