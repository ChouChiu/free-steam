import { describe, expect, test } from "bun:test";
import {
  DEFAULT_SOURCES_REVISION,
  DEPRECATED_BUILTIN_SOURCE_IDS,
  getDefaultSourceSeeds,
  getDefaultSources,
} from "./defaults.ts";

describe("getDefaultSources", () => {
  test("returns unique IDs and URLs with strictly ascending priorities", () => {
    const list = getDefaultSources();
    expect(list.length).toBeGreaterThanOrEqual(20);
    const ids = new Set(list.map((s) => s.id));
    const urls = new Set(list.map((s) => s.repo_or_url.toLowerCase()));
    expect(ids.size).toBe(list.length);
    expect(urls.size).toBe(list.length);

    for (let i = 1; i < list.length; i++) {
      expect(list[i].priority).toBeGreaterThan(list[i - 1].priority);
    }
  });

  test("enabled presets are zero-barrier and disabled presets declare API keys", () => {
    const list = getDefaultSources();
    for (const src of list) {
      expect(src.api_key).toBeNull();
      if (src.kind === "http_api") {
        expect(src.repo_or_url.startsWith("https://")).toBe(true);
      } else {
        expect(/^[^/\s]+\/[^/\s]+$/.test(src.repo_or_url)).toBe(true);
        expect(src.branch_template).toBe("{appid}");
      }
      if (src.enabled) {
        expect(src.repo_or_url.includes("{apikey}")).toBe(false);
        expect(
          Object.values(src.headers).some((value) =>
            value.includes("{apikey}"),
          ),
        ).toBe(false);
      } else {
        const needsKey =
          src.repo_or_url.includes("{apikey}") ||
          Object.values(src.headers).some((value) =>
            value.includes("{apikey}"),
          );
        expect(needsKey).toBe(true);
      }
    }
  });

  test("includes Walftech headers, Steam CDN, KeySteam Lua, and steam.run presets", () => {
    const byId = new Map(
      getDefaultSources().map((source) => [source.id, source]),
    );
    const walftech = byId.get("api-walftech");
    expect(walftech?.enabled).toBe(true);
    expect(walftech?.adapter).toBe("bundle_archive");
    expect(walftech?.headers.Referer).toBe("https://walftech.com/");
    expect(walftech?.headers["User-Agent"]).toContain("Mozilla/5.0");

    const steamCdn = byId.get("api-steam-cdn");
    expect(steamCdn?.enabled).toBe(true);
    expect(steamCdn?.adapter).toBe("steam_cdn");

    const keyLua = byId.get("api-shikilua-keysteam");
    expect(keyLua?.adapter).toBe("key_lua");
    expect(keyLua?.index_url).toContain("lua-map.json");
    expect(keyLua?.repo_or_url).toContain("{folder}");

    const steamRun = byId.get("api-steamrun-depot");
    expect(steamRun?.adapter).toBe("depot_index");

    expect(byId.get("api-hubcap")?.headers.Authorization).toBe(
      "Bearer {apikey}",
    );
    expect(byId.get("api-ryuu")?.headers["X-Auth-Key"]).toBe("{apikey}");
    expect(byId.get("api-manifesthub2")?.enabled).toBe(false);
    expect(byId.get("api-depotbox")?.headers["X-API-Key"]).toBe("{apikey}");
  });

  test("marks newly introduced sources with the current seed revision", () => {
    const seeds = getDefaultSourceSeeds();
    expect(DEFAULT_SOURCES_REVISION).toBe(3);
    const newIds = seeds
      .filter((source) => source.since === DEFAULT_SOURCES_REVISION)
      .map((source) => source.id);
    expect(newIds).toContain("api-lingxi-depotkeys");
    expect(newIds).toContain("api-sac-depotkeys-jsdelivr");
    expect(newIds).toContain("api-onlydead-depotkeys-jsdelivr");
    expect(newIds).toContain("api-luatools-manifest-hydrator");
    expect(newIds).toContain("gh-auiowu-mau");
    expect(DEPRECATED_BUILTIN_SOURCE_IDS).toContain("gh-dc190-manifesthub");
    for (const deprecatedId of DEPRECATED_BUILTIN_SOURCE_IDS) {
      expect(seeds.some((source) => source.id === deprecatedId)).toBe(false);
    }
  });
});
