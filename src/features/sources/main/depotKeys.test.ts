import { describe, expect, test } from "bun:test";
import { AppDatabase } from "@shared/main/db.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig } from "@shared/types/index.ts";
import {
  ensureDepotKeysSynced,
  iterDepotKeysStream,
  parseDepotKeysEntries,
} from "./depotKeys.ts";

const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);

const testCfg: AppConfig = {
  active_backend: "slsteam_moon",
  steam_path_override: null,
  greenluma_dir: null,
  export_dir: null,
  proxy_url: null,
  github_mirror: null,
  github_token: null,
  language: "zh-cn",
  dark_theme: true,
  sources: [],
};

describe("SQLite-indexed depotKeys", () => {
  test("parses only valid numeric depot IDs with 64-hex keys", () => {
    const entries = parseDepotKeysEntries(
      JSON.stringify({
        "731": KEY_A,
        bad: KEY_B,
        "732": "short",
        "733": KEY_B,
      }),
    );
    expect(entries).toEqual([
      [731, KEY_A],
      [733, KEY_B],
    ]);
  });

  test("ingests on 200 and skips re-parsing on HTTP 304", async () => {
    const db = AppDatabase.openInMemory();
    let calls = 0;
    let lastIfNoneMatch: string | undefined;

    const fakeHttp = {
      async request(
        _url: string,
        _cfg: unknown,
        opts?: { headers?: Record<string, string> },
      ) {
        calls += 1;
        lastIfNoneMatch = opts?.headers?.["If-None-Match"];
        if (calls === 1) {
          return new Response(JSON.stringify({ "731": KEY_A }), {
            status: 200,
            headers: { etag: '"etag-1"' },
          });
        }
        return new Response(null, { status: 304 });
      },
    } as unknown as HttpClientPool;

    await ensureDepotKeysSynced(
      fakeHttp,
      db,
      "dk-src",
      "https://example.com/depotkeys.json",
      testCfg,
    );
    expect(db.getDepotKeysBatch("dk-src", [731]).get(731)).toBe(KEY_A);
    expect(db.getDepotKeyMeta("dk-src")?.etag).toBe('"etag-1"');

    // Expire updated_at so next call issues conditional request
    db.touchDepotKeyMeta("dk-src", 0);
    await ensureDepotKeysSynced(
      fakeHttp,
      db,
      "dk-src",
      "https://example.com/depotkeys.json",
      testCfg,
    );
    expect(lastIfNoneMatch).toBe('"etag-1"');
    expect(db.getDepotKeysBatch("dk-src", [731]).get(731)).toBe(KEY_A);
    expect(db.getDepotKeyMeta("dk-src")?.updated_at).toBeGreaterThan(0);
    db.close();
  });

  test("iterDepotKeysStream parses pairs split across arbitrary chunk boundaries", async () => {
    const encoder = new TextEncoder();
    const json = JSON.stringify({
      "101": KEY_A.toUpperCase(),
      bad: KEY_B,
      "202": KEY_B,
      "303": "not-hex",
      "404": KEY_A,
    });
    // Split every 7 bytes so keys, colons, quotes, and 64-hex values break across chunks
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (let i = 0; i < json.length; i += 7) {
          controller.enqueue(encoder.encode(json.slice(i, i + 7)));
        }
        controller.close();
      },
    });
    const collected: Array<[number, string]> = [];
    for await (const batch of iterDepotKeysStream(body, 2)) {
      collected.push(...batch);
    }
    expect(collected).toEqual([
      [101, KEY_A],
      [202, KEY_B],
      [404, KEY_A],
    ]);
  });

  test("replaceDepotKeysAsync preserves existing data when stream fails mid-way", async () => {
    const db = AppDatabase.openInMemory();
    db.replaceDepotKeys("dk-src", [[731, KEY_A]], {
      etag: '"v1"',
      lastModified: null,
      updatedAt: 100,
    });

    async function* failingChunks(): AsyncGenerator<Array<[number, string]>> {
      yield [[732, KEY_B]];
      throw new Error("network reset");
    }

    await expect(
      db.replaceDepotKeysAsync("dk-src", failingChunks(), {
        etag: '"v2"',
        lastModified: null,
        updatedAt: 200,
      }),
    ).rejects.toThrow("network reset");

    expect(db.getDepotKeysBatch("dk-src", [731, 732]).get(731)).toBe(KEY_A);
    expect(db.getDepotKeysBatch("dk-src", [731, 732]).has(732)).toBe(false);
    expect(db.getDepotKeyMeta("dk-src")?.etag).toBe('"v1"');
    db.close();
  });
});
