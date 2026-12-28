import { describe, expect, test } from "bun:test";
import { zipAsync } from "@shared/main/archive.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import {
  clearSteamCdnCaches,
  extractSteamCdnManifest,
  fetchManifestViaSteamCdn,
  isSteamManifestBytes,
  parseSteamCdnServers,
  parseSteamRequestCode,
} from "./steamCdn.ts";

const MANIFEST_BYTES = new Uint8Array([0xd0, 0x17, 0xf6, 0x71, 1, 2, 3, 4]);

const testCfg = {
  proxy_url: null,
  github_mirror: null,
  github_token: null,
} as unknown as AppConfig;

const steamCdnSource: SourceConfig = {
  id: "api-steam-cdn",
  name: "Steam CDN",
  kind: "http_api",
  enabled: true,
  priority: 10,
  repo_or_url:
    "https://api.steampowered.com/IContentServerDirectoryService/GetServersForSteamPipe/v1/?cell_id=0&max_servers=20",
  api_key: null,
  branch_template: null,
  headers: {},
  adapter: "steam_cdn",
  index_url: null,
};

describe("steamCdn", () => {
  test("parses and ranks CDN servers", () => {
    expect(
      parseSteamCdnServers({
        response: {
          servers: [
            {
              host: "b.steamcontent.com",
              weighted_load: 50,
              https_support: "mandatory",
            },
            {
              host: "a.steamcontent.com",
              weighted_load: 10,
              https_support: "mandatory",
            },
            {
              host: "a.steamcontent.com",
              weighted_load: 1,
              https_support: "mandatory",
            },
            {
              host: "http-only.steamcontent.com",
              weighted_load: 1,
              https_support: "none",
            },
            {
              vhost: "c.steamcontent.com",
              load: 20,
              https_support: "optional",
            },
          ],
        },
      }),
    ).toEqual([
      "a.steamcontent.com",
      "c.steamcontent.com",
      "b.steamcontent.com",
    ]);
    expect(parseSteamCdnServers(null)).toEqual([]);
  });

  test("parses plain and steam.run JSON request codes", () => {
    expect(parseSteamRequestCode(" 3189646863272955108 ", "plain")).toBe(
      "3189646863272955108",
    );
    expect(
      parseSteamRequestCode(
        '{"content":"5191554655485281952"}',
        "steamrun-json",
      ),
    ).toBe("5191554655485281952");
    expect(parseSteamRequestCode("not-a-code", "plain")).toBeNull();
    expect(parseSteamRequestCode("{}", "steamrun-json")).toBeNull();
  });

  test("extracts raw manifest bytes from CDN zip entry z", async () => {
    expect(isSteamManifestBytes(MANIFEST_BYTES)).toBe(true);
    const zipped = await zipAsync({ z: MANIFEST_BYTES });
    const extracted = await extractSteamCdnManifest(zipped);
    expect(extracted).toEqual(MANIFEST_BYTES);
    const raw = await extractSteamCdnManifest(MANIFEST_BYTES);
    expect(raw).toEqual(MANIFEST_BYTES);
    await expect(
      extractSteamCdnManifest(new Uint8Array([1, 2, 3, 4])),
    ).rejects.toThrow("Invalid Steam CDN manifest payload");
  });

  test("discovers hosts, resolves a request code, and falls back across hosts", async () => {
    clearSteamCdnCaches();
    const cdnZip = await zipAsync({ z: MANIFEST_BYTES });
    const requested: string[] = [];
    let cdnUserAgent: string | undefined;
    const fakeHttp = {
      async request(
        url: string,
        _cfg: unknown,
        options?: { headers?: Record<string, string> },
      ) {
        requested.push(url);
        if (url.startsWith("http://167.235.229.108/check_apis")) {
          return new Response("null", { status: 500 });
        }
        if (url.includes("IContentServerDirectoryService")) {
          return Response.json({
            response: {
              servers: [
                {
                  host: "bad.steamcontent.com",
                  weighted_load: 1,
                  https_support: "mandatory",
                },
                {
                  host: "good.steamcontent.com",
                  weighted_load: 2,
                  https_support: "mandatory",
                },
              ],
            },
          });
        }
        if (url === "https://gmrc.wudrm.com/manifest/123456") {
          return new Response("503", { status: 503 });
        }
        if (url === "http://gmrc.wudrm.com/manifest/123456") {
          return new Response("998877", { status: 200 });
        }
        if (url.startsWith("https://bad.steamcontent.com/")) {
          return new Response("unavailable", { status: 503 });
        }
        if (url.startsWith("https://good.steamcontent.com/")) {
          cdnUserAgent = options?.headers?.["User-Agent"];
          expect(url).toBe(
            "https://good.steamcontent.com/depot/441/manifest/123456/5/998877",
          );
          return new Response(cdnZip, { status: 200 });
        }
        return new Response("not found", { status: 404 });
      },
    } as unknown as HttpClientPool;

    const bytes = await fetchManifestViaSteamCdn(
      fakeHttp,
      testCfg,
      steamCdnSource,
      440,
      441,
      "123456",
    );
    expect(bytes).toEqual(MANIFEST_BYTES);
    expect(cdnUserAgent).toBe("Valve/Steam HTTP Client 1.0");
    expect(
      requested.some((url) => url.startsWith("https://good.steamcontent.com/")),
    ).toBe(true);
    clearSteamCdnCaches();
  });

  for (const status of [401, 403, 404]) {
    test(`advances to the next request-code provider on CDN HTTP ${status}`, async () => {
      clearSteamCdnCaches();
      const requests: string[] = [];
      const firstCodeUrl = "https://gmrc.wudrm.com/manifest/123456";
      const secondCodeUrl = "http://gmrc.wudrm.com/manifest/123456";
      const firstHost =
        "https://first.steamcontent.com/depot/441/manifest/123456/5";
      const fakeHttp = {
        async request(url: string) {
          requests.push(url);
          if (url === steamCdnSource.repo_or_url) {
            return Response.json({
              response: {
                servers: [
                  { host: "first.steamcontent.com", load: 1 },
                  { host: "second.steamcontent.com", load: 2 },
                ],
              },
            });
          }
          if (url === firstCodeUrl) return new Response("111");
          if (url === secondCodeUrl) return new Response("222");
          if (url === `${firstHost}/111`) return new Response(null, { status });
          if (url === `${firstHost}/222`) return new Response(MANIFEST_BYTES);
          throw new Error(`Unexpected request: ${url}`);
        },
      } as unknown as HttpClientPool;

      try {
        expect(
          await fetchManifestViaSteamCdn(
            fakeHttp,
            testCfg,
            steamCdnSource,
            440,
            441,
            "123456",
          ),
        ).toEqual(MANIFEST_BYTES);
        expect(requests).toEqual([
          steamCdnSource.repo_or_url,
          firstCodeUrl,
          `${firstHost}/111`,
          secondCodeUrl,
          `${firstHost}/222`,
        ]);
      } finally {
        clearSteamCdnCaches();
      }
    });
  }
});
