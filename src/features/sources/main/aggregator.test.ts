import { describe, expect, test } from "bun:test";
import { zipAsync } from "@shared/main/archive.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import { SqliteConnection } from "@shared/main/sqlite.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import {
  fetchManifestBundle,
  fusionRaceCandidates,
  raceCandidates,
} from "./aggregator.ts";
import { SourcesRepo } from "./repo.ts";

const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);

function source(overrides: Partial<SourceConfig>): SourceConfig {
  return {
    id: "src",
    name: "Source",
    kind: "http_api",
    enabled: true,
    priority: 10,
    repo_or_url: "https://example.com/{appid}.zip",
    api_key: null,
    branch_template: null,
    headers: {},
    adapter: "auto",
    index_url: null,
    ...overrides,
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new Error("aborted"));
      },
      { once: true },
    );
  });
}

describe("raceCandidates (hedged racing)", () => {
  test("beats slow failing sources via concurrent hedging and aborts losers", async () => {
    const aborted: string[] = [];
    const candidates = [
      { id: "slow-1" },
      { id: "slow-2" },
      { id: "fast-3" },
      { id: "never-4" },
    ];
    const t0 = performance.now();
    const winner = await raceCandidates(
      candidates,
      async (c, signal) => {
        signal.addEventListener("abort", () => aborted.push(c.id), {
          once: true,
        });
        if (c.id === "fast-3") {
          await sleep(25, signal);
          return c.id;
        }
        await sleep(800, signal);
        return c.id;
      },
      { hedgeDelayMs: 30, maxConcurrent: 3 },
    );
    const elapsed = performance.now() - t0;

    expect(winner).toBe("fast-3");
    expect(elapsed).toBeLessThan(200);
    expect(aborted).toContain("slow-1");
    expect(aborted).toContain("slow-2");
  });

  test("rejects cleanly when all candidates fail", async () => {
    await expect(
      raceCandidates(
        [{ id: "a" }, { id: "b" }],
        async () => {
          throw new Error("boom");
        },
        { hedgeDelayMs: 10, maxConcurrent: 2 },
      ),
    ).rejects.toThrow("所有清单源均未能获取");
  });
});

describe("fusionRaceCandidates (multi-source fusion)", () => {
  test("collects top 2 winners within grace window and aborts slow losers", async () => {
    const aborted: string[] = [];
    const candidates = [{ id: "fast-1" }, { id: "fast-2" }, { id: "slow-3" }];
    const winners = await fusionRaceCandidates(
      candidates,
      async (c, signal) => {
        signal.addEventListener("abort", () => aborted.push(c.id), {
          once: true,
        });
        if (c.id === "fast-1") {
          await sleep(10, signal);
          return c.id;
        }
        if (c.id === "fast-2") {
          await sleep(25, signal);
          return c.id;
        }
        await sleep(500, signal);
        return c.id;
      },
      { hedgeDelayMs: 5, maxConcurrent: 3, graceMs: 120 },
    );
    expect(winners).toEqual(["fast-1", "fast-2"]);
    expect(aborted).toContain("slow-3");
  });
});

describe("fetchManifestBundle completion", () => {
  test("backfills an explicit primary from an app-level archive donor", async () => {
    const encoder = new TextEncoder();
    const fastZip = await zipAsync({
      "1.lua": encoder.encode(`addappid(1,1,"${KEY_A}")`),
    });
    const manifestBytes = new Uint8Array([0xd0, 0x17, 0xf6, 0x71, 9, 8, 7]);
    const archiveZip = await zipAsync({
      "1.lua": encoder.encode(
        `addappid(1,1,"${KEY_A}")\nsetManifestid(1,"123")\naddappid(2,1,"${KEY_B}")\nsetManifestid(2,"456")`,
      ),
      "2.lua": encoder.encode(`addappid(2,1,"${KEY_B}")`),
      "1_123.manifest": manifestBytes,
      "2_456.manifest": manifestBytes,
    });
    const requested: string[] = [];
    const fakeHttp = {
      async request(url: string) {
        requested.push(url);
        if (url.includes("fast.example")) {
          return new Response(fastZip, {
            status: 200,
            headers: { "content-type": "application/zip" },
          });
        }
        if (url.includes("archive.example")) {
          return new Response(archiveZip, {
            status: 200,
            headers: { "content-type": "application/zip" },
          });
        }
        return new Response("not found", { status: 404 });
      },
    } as unknown as HttpClientPool;
    const config = {
      proxy_url: null,
      github_mirror: null,
      github_token: null,
      sources: [
        source({
          id: "fast",
          name: "Fast",
          repo_or_url: "https://fast.example/{appid}.zip",
          priority: 10,
        }),
        source({
          id: "archive",
          name: "Archive",
          adapter: "bundle_archive",
          repo_or_url: "https://archive.example/{appid}.zip",
          priority: 20,
        }),
      ],
    } as unknown as AppConfig;
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);

    const progress: string[] = [];
    const bundle = await fetchManifestBundle(
      fakeHttp,
      repo,
      config,
      1,
      "fast",
      (message) => progress.push(message),
    );

    expect(bundle.source_id).toBe("fast");
    expect(bundle.depots.map((depot) => depot.depot_id)).toEqual([1, 2]);
    expect(bundle.depots[0]).toMatchObject({
      manifest_id: "123",
      decryption_key: KEY_A,
      manifest_filename: "1_123.manifest",
    });
    expect(bundle.depots[0]?.manifest_bytes).toEqual(manifestBytes);
    expect(bundle.depots[1]).toMatchObject({
      manifest_id: "456",
      decryption_key: KEY_B,
      manifest_filename: "2_456.manifest",
    });
    expect(bundle.depots[1]?.manifest_bytes).toEqual(manifestBytes);
    expect(
      requested.filter((url) => /(?:fast|archive)\.example/.test(url)),
    ).toEqual(["https://fast.example/1.zip", "https://archive.example/1.zip"]);
    expect(progress).toContain("正在请求指定清单源: Fast");
    expect(progress).toContain("正在通过 Archive 补全缺失的 .manifest 文件...");
    expect(
      repo.listSourceHealth().find((entry) => entry.source_id === "archive")
        ?.success_count,
    ).toBe(1);
    conn.close();
  });
});
