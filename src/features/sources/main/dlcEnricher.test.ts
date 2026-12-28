import { describe, expect, test } from "bun:test";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { mergeLuaDlcsFile } from "@features/backends/main/helpers.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import { SqliteConnection } from "@shared/main/sqlite.ts";
import { parseLua } from "@shared/steam/luaScript.ts";
import { clearSteamcmdCache } from "@shared/steam/steamcmd.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import {
  clearAppAccessTokenCache,
  parseAppAccessTokens,
} from "./appAccessTokens.ts";
import { buildDlcCompletionBundle } from "./dlcCompletion.ts";
import { enrichBundleWithAppInfo } from "./dlcEnricher.ts";
import { extractPublicDepotsWithDlc } from "./publicDepots.ts";
import { SourcesRepo } from "./repo.ts";

const KEY_BASE = "1".repeat(64);
const KEY_DLC = "2".repeat(64);

function makeKeyDbSource(id = "keydb"): SourceConfig {
  return {
    id,
    name: "KeyDB",
    kind: "http_api",
    enabled: true,
    priority: 10,
    repo_or_url: "https://keys.example/depotkeys.json",
    api_key: null,
    branch_template: null,
    headers: {},
    adapter: "key_db",
    index_url: null,
  };
}

describe("extractPublicDepotsWithDlc", () => {
  test("parses dlcappid and flags depotfromapp shared redistributables", () => {
    const entries = extractPublicDepotsWithDlc({
      "228988": { depotfromapp: "228980", sharedinstall: "1" },
      "294101": { manifests: { public: { gid: "111" } } },
      "294105": {
        dlcappid: "1392840",
        manifests: { public: { gid: "222" } },
      },
      branches: { public: { buildid: "1" } },
    });

    expect(entries).toEqual([
      { depotId: 228988, manifestId: null, dlcAppId: null, isShared: true },
      { depotId: 294101, manifestId: "111", dlcAppId: null, isShared: false },
      {
        depotId: 294105,
        manifestId: "222",
        dlcAppId: 1392840,
        isShared: false,
      },
    ]);
  });
});

describe("parseAppAccessTokens", () => {
  test("extracts positive numeric tokens and ignores zero or invalid values", () => {
    const map = parseAppAccessTokens({
      "1245620": "1234567890",
      "2778580": 987654321,
      "999": "0",
      bad: "abc",
    });
    expect(map.get(1245620)).toBe("1234567890");
    expect(map.get(2778580)).toBe("987654321");
    expect(map.has(999)).toBe(false);
  });
});

describe("enrichBundleWithAppInfo & buildDlcCompletionBundle", () => {
  test("adds missing DLC IDs, DLC depots, depot keys, and tokens from pools", async () => {
    clearAppAccessTokenCache();
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    repo.replaceDepotKeys("keydb", [[294105, KEY_DLC]], {
      etag: null,
      lastModified: null,
      updatedAt: Date.now(),
    });

    const fakeHttp = {
      async request(url: string) {
        if (url.includes("appaccesstokens.json")) {
          return new Response(
            JSON.stringify({ "294100": "555555", "1392840": "666666" }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("not found", { status: 404 });
      },
    } as unknown as HttpClientPool;

    const config = {
      proxy_url: null,
      github_mirror: null,
      github_token: null,
      sources: [makeKeyDbSource("keydb")],
    } as unknown as AppConfig;

    const bundle: ManifestBundle = {
      app_id: 294100,
      source_id: "fast",
      depots: [
        {
          depot_id: 294101,
          manifest_id: "111",
          decryption_key: KEY_BASE,
          manifest_filename: null,
          manifest_bytes: null,
        },
      ],
      dlc_ids: [],
      tokens: [],
    };

    const stats = await enrichBundleWithAppInfo(
      fakeHttp,
      repo,
      config,
      bundle,
      {
        app_id: 294100,
        name: "RimWorld",
        dlc_ids: [1392840, 1826140],
        depots: {
          "228988": { depotfromapp: "228980", sharedinstall: "1" },
          "294101": { manifests: { public: { gid: "111" } } },
          "294105": {
            dlcappid: "1392840",
            manifests: { public: { gid: "222" } },
          },
        },
      },
    );

    expect(stats.addedDlcIds).toBe(2);
    expect(stats.addedDepots).toBe(1);
    expect(stats.addedTokens).toBe(2);
    expect(bundle.dlc_ids).toEqual([1392840, 1826140]);
    expect(bundle.depots.map((d) => d.depot_id)).toEqual([294101, 294105]);
    expect(bundle.depots[1]).toMatchObject({
      depot_id: 294105,
      manifest_id: "222",
      decryption_key: KEY_DLC,
    });
    expect(bundle.tokens).toEqual([
      [294100, "555555"],
      [1392840, "666666"],
    ]);
    conn.close();
  });

  test("buildDlcCompletionBundle builds DLC-only bundle and hydrates manifests", async () => {
    clearSteamcmdCache();
    clearAppAccessTokenCache();
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    repo.replaceDepotKeys("keydb", [[2778580, KEY_DLC]], {
      etag: null,
      lastModified: null,
      updatedAt: Date.now(),
    });

    const fakeHttp = {
      async request(url: string) {
        if (url.includes("api.steamcmd.net/v1/info/1245620")) {
          return new Response(
            JSON.stringify({
              data: {
                "1245620": {
                  common: { name: "ELDEN RING" },
                  extended: { listofdlc: "1896300,2778580" },
                  depots: {
                    "1245621": { manifests: { public: { gid: "100" } } },
                    "2778580": {
                      dlcappid: "2778580",
                      manifests: { public: { gid: "900" } },
                    },
                  },
                },
              },
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response("not found", { status: 404 });
      },
    } as unknown as HttpClientPool;

    const config = {
      proxy_url: null,
      github_mirror: null,
      github_token: null,
      sources: [makeKeyDbSource("keydb")],
    } as unknown as AppConfig;

    const manifestBytes = new Uint8Array([0xd0, 0x17, 0xf6, 0x71, 1, 2, 3]);
    const bundle = await buildDlcCompletionBundle(
      fakeHttp,
      repo,
      config,
      1245620,
      [2778580],
      async (target) => {
        for (const d of target.depots) {
          d.manifest_bytes = manifestBytes;
          d.manifest_filename = `${d.depot_id}_${d.manifest_id}.manifest`;
        }
      },
    );

    expect(bundle.dlc_ids).toEqual([2778580]);
    expect(bundle.depots).toHaveLength(1);
    expect(bundle.depots[0]).toMatchObject({
      depot_id: 2778580,
      manifest_id: "900",
      decryption_key: KEY_DLC,
      manifest_filename: "2778580_900.manifest",
    });
    expect(bundle.depots[0]?.manifest_bytes).toEqual(manifestBytes);
    conn.close();
  });
});

test("supplements Store DLC IDs when SteamCMD has no app info", async () => {
  const appId = 710001;
  const requests: string[] = [];
  const http = {
    async request(url: string) {
      requests.push(url);
      if (url.includes("/api/dlcforapp/")) {
        return Response.json({
          dlc: [{ id: "71" }, { id: 71 }, { id: appId }],
        });
      }
      return new Response(null, { status: 404 });
    },
  } as unknown as HttpClientPool;
  const config = { sources: [] } as unknown as AppConfig;
  const conn = SqliteConnection.openInMemory();
  let donorCalls = 0;
  try {
    const result = await buildDlcCompletionBundle(
      http,
      new SourcesRepo(conn),
      config,
      appId,
      null,
      async () => {
        throw new Error("Unexpected manifest download");
      },
      async () => {
        donorCalls++;
        return {
          app_id: appId,
          source_id: "donor",
          depots: [],
          dlc_ids: [72],
          tokens: [],
        };
      },
    );
    expect(result.dlc_ids).toEqual([71, 72]);
    expect(donorCalls).toBe(1);
    expect(
      requests.filter((url) => url.includes("/api/dlcforapp/")),
    ).toHaveLength(1);
  } finally {
    conn.close();
    clearSteamcmdCache();
    clearAppAccessTokenCache();
  }
});

test("fills a selected DLC depot from a donor without adding unrelated DLCs or shared depots", async () => {
  const appId = 710002;
  const http = {
    async request(url: string) {
      if (url.endsWith(`/${appId}`)) {
        return Response.json({
          data: {
            [appId]: {
              extended: { listofdlc: "81,82" },
              depots: {
                "91": { dlcappid: "81", manifests: { public: { gid: "901" } } },
                "92": { dlcappid: "82", manifests: { public: { gid: "902" } } },
                "93": {
                  dlcappid: "81",
                  depotfromapp: "999",
                  manifests: { public: { gid: "903" } },
                },
              },
            },
          },
        });
      }
      return new Response(null, { status: 404 });
    },
  } as unknown as HttpClientPool;
  const config = { sources: [] } as unknown as AppConfig;
  const conn = SqliteConnection.openInMemory();
  const bytes = new Uint8Array([0xd0, 0x17, 0xf6, 0x71]);
  let donorCalls = 0;
  try {
    const result = await buildDlcCompletionBundle(
      http,
      new SourcesRepo(conn),
      config,
      appId,
      [81],
      async () => {
        throw new Error("Donor already filled manifest bytes");
      },
      async () => {
        donorCalls++;
        return {
          app_id: appId,
          source_id: "donor",
          depots: [91, 92, 93].map((depot_id) => ({
            depot_id,
            manifest_id: String(depot_id + 810),
            decryption_key: KEY_DLC,
            manifest_filename: null,
            manifest_bytes: bytes,
          })),
          dlc_ids: [81, 82],
          tokens: [],
        };
      },
    );
    expect(donorCalls).toBe(1);
    expect(result.dlc_ids).toEqual([81]);
    expect(result.depots).toHaveLength(1);
    expect(result.depots[0]).toMatchObject({
      depot_id: 91,
      decryption_key: KEY_DLC,
      manifest_bytes: bytes,
    });
  } finally {
    conn.close();
    clearSteamcmdCache();
    clearAppAccessTokenCache();
  }
});

describe("mergeLuaDlcsFile", () => {
  test("creates a DLC-supplement lua for owned base games and merges non-destructively into existing lua", async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), "fs-dlc-merge-"));
    try {
      const luaPath = path.join(tmpDir, "1245620.lua");

      const created = await mergeLuaDlcsFile(luaPath, {
        app_id: 1245620,
        depots: [
          {
            depot_id: 2778580,
            manifest_id: "900",
            decryption_key: KEY_DLC,
            manifest_filename: null,
            manifest_bytes: null,
          },
        ],
        dlc_ids: [1922350, 2778580],
        tokens: [[2778580, "777"]],
      });
      expect(created.addedDepots).toBe(1);
      const parsedCreated = parseLua(created.luaText, 1245620);
      expect(parsedCreated.dlc_ids).toEqual([1922350]);
      expect(parsedCreated.depots.map((d) => d.depot_id)).toEqual([2778580]);

      const merged = await mergeLuaDlcsFile(luaPath, {
        app_id: 1245620,
        depots: [
          {
            depot_id: 1896300,
            manifest_id: "800",
            decryption_key: KEY_BASE,
            manifest_filename: null,
            manifest_bytes: null,
          },
        ],
        dlc_ids: [1896300, 2855530],
        tokens: [],
      });
      expect(merged.addedDepots).toBe(1);
      const parsedMerged = parseLua(merged.luaText, 1245620);
      expect(parsedMerged.dlc_ids).toEqual([1922350, 2855530]);
      expect(parsedMerged.depots.map((d) => d.depot_id)).toEqual([
        1896300, 2778580,
      ]);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
