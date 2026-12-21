import { describe, expect, test } from "bun:test";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { CoverCache, pruneDirAsync } from "./coverCache.ts";
import { writeFileAtomicAsync } from "./fs.ts";
import type { HttpClientPool } from "./net.ts";

describe("coverCache", () => {
  test("async atomic write and prune enforce limits", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "fs-cover-"));
    try {
      const cache = new CoverCache(dir);
      const payload = new Uint8Array(100).fill(0x78);
      for (let i = 1; i <= 6; i++) {
        const p = cache.filePath(i);
        await writeFileAtomicAsync(p, payload);
        const stat = await fsp.stat(p);
        expect(stat.size).toBe(100);
      }
      await pruneDirAsync(dir, 350, 3);
      const remaining = await fsp.readdir(dir);
      expect(remaining.length).toBeLessThanOrEqual(3);
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });

  test("deduplicates concurrent fetches for same appId", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "fs-cover-dedup-"));
    let calls = 0;
    const mockHttp = {
      async requestWithProxy() {
        calls += 1;
        await new Promise((r) => setTimeout(r, 20));
        return new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { "content-length": "4" },
        });
      },
    } as unknown as HttpClientPool;

    try {
      const cache = new CoverCache(dir);
      const [a, b, c] = await Promise.all([
        cache.getOrFetch(730, mockHttp, null),
        cache.getOrFetch(730, mockHttp, null),
        cache.getOrFetch(730, mockHttp, null),
      ]);
      expect(calls).toBe(1);
      expect(a.byteLength).toBe(4);
      expect(b.byteLength).toBe(4);
      expect(c.byteLength).toBe(4);
      await new Promise((r) => setTimeout(r, 15));
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });

  test("rejects oversized content-length header before buffering", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "fs-cover-cap-"));
    let cancelled = false;
    const mockHttp = {
      async requestWithProxy() {
        const body = new ReadableStream({
          cancel() {
            cancelled = true;
          },
        });
        return new Response(body, {
          status: 200,
          headers: { "content-length": String(50 * 1024 * 1024) },
        });
      },
    } as unknown as HttpClientPool;

    try {
      const cache = new CoverCache(dir);
      await expect(cache.getOrFetch(999, mockHttp, null)).rejects.toThrow(
        "too large",
      );
      expect(cancelled).toBe(true);
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });

  test("serves repeated reads from in-memory LRU even after file removal", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "fs-cover-lru-"));
    try {
      const cache = new CoverCache(dir);
      const file = cache.filePath(440);
      await fsp.writeFile(file, new Uint8Array([9, 8, 7, 6]));
      const first = await cache.getOrFetch(440, null as never, null);
      expect(first.byteLength).toBe(4);
      // Remove disk file — second read must hit memory LRU without touching disk
      await fsp.unlink(file);
      const second = await cache.getOrFetch(440, null as never, null);
      expect(Array.from(second)).toEqual([9, 8, 7, 6]);
      cache.clearMemory();
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });

  test("negative-caches 404 covers and resets on clearMemory()", async () => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "fs-cover-404-"));
    let calls = 0;
    const mockHttp = {
      async requestWithProxy() {
        calls += 1;
        return new Response("missing", { status: 404 });
      },
    } as unknown as HttpClientPool;

    try {
      const cache = new CoverCache(dir);
      await expect(cache.getOrFetch(123456, mockHttp, null)).rejects.toThrow(
        "404",
      );
      await expect(cache.getOrFetch(123456, mockHttp, null)).rejects.toThrow(
        "cached miss",
      );
      expect(calls).toBe(1);

      cache.clearMemory();
      await expect(cache.getOrFetch(123456, mockHttp, null)).rejects.toThrow(
        "404",
      );
      expect(calls).toBe(2);
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  });
});
