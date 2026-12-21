import { describe, expect, it } from "bun:test";
import type { SourceConfig } from "../types/index.ts";
import { AppDatabase } from "./db.ts";

const sampleSources = (): SourceConfig[] => [
  {
    id: "src-a",
    name: "Source A",
    kind: "http_api",
    enabled: true,
    priority: 10,
    repo_or_url: "https://example.com/{appid}.zip",
    api_key: null,
    branch_template: null,
  },
  {
    id: "src-b",
    name: "Source B",
    kind: "git_hub_repo",
    enabled: true,
    priority: 20,
    repo_or_url: "owner/repo",
    api_key: null,
    branch_template: "{appid}",
  },
];

describe("AppDatabase", () => {
  it("persists settings patch and active backend cleanly without TOML", () => {
    const db = AppDatabase.openInMemory();
    const initial = db.loadConfig(sampleSources);
    expect(initial.sources).toHaveLength(2);
    expect(initial.dark_theme).toBe(true);

    db.saveSettingsPatch({
      steam_path_override: "  /opt/steam  ",
      greenluma_dir: "",
      export_dir: "/tmp/exports",
      proxy_url: "http://127.0.0.1:7890",
      github_mirror: "",
      github_token: "ghp_test",
      dark_theme: false,
      language: "en-us",
    });
    db.setActiveBackend("manual_export");

    const loaded = db.loadConfig(sampleSources);
    expect(loaded.steam_path_override).toBe("/opt/steam");
    expect(loaded.greenluma_dir).toBeNull();
    expect(loaded.export_dir).toBe("/tmp/exports");
    expect(loaded.proxy_url).toBe("http://127.0.0.1:7890");
    expect(loaded.github_mirror).toBeNull();
    expect(loaded.github_token).toBe("ghp_test");
    expect(loaded.dark_theme).toBe(false);
    expect(loaded.language).toBe("en-us");
    expect(loaded.active_backend).toBe("manual_export");
    db.close();
  });

  it("manages sources lifecycle, reorder, move, and reset", () => {
    const db = AppDatabase.openInMemory();
    db.seedSourcesIfEmpty(sampleSources());
    db.upsertSource({
      id: "custom-1",
      name: "Custom",
      kind: "http_api",
      enabled: true,
      priority: 30,
      repo_or_url: "https://custom/{appid}.zip",
      api_key: "k",
      branch_template: null,
    });
    expect(db.listSources().map((s) => s.id)).toEqual([
      "src-a",
      "src-b",
      "custom-1",
    ]);

    db.reorderSources(["custom-1", "src-b", "src-a"]);
    expect(db.listSources().map((s) => s.id)).toEqual([
      "custom-1",
      "src-b",
      "src-a",
    ]);

    db.moveSource("src-a", -1);
    expect(db.listSources().map((s) => s.id)).toEqual([
      "custom-1",
      "src-a",
      "src-b",
    ]);

    db.toggleSource("src-a", false);
    expect(db.listSources().find((s) => s.id === "src-a")?.enabled).toBe(false);

    db.removeSource("custom-1");
    expect(db.listSources()).toHaveLength(2);

    db.resetBuiltinSources(sampleSources());
    expect(db.listSources().map((s) => s.id)).toEqual(["src-a", "src-b"]);
    db.close();
  });

  it("tracks EWMA latency and opens/closes circuit breaker", () => {
    const db = AppDatabase.openInMemory();
    const t0 = 1_000_000;
    db.recordSourceOutcome("s1", false, 500, t0);
    db.recordSourceOutcome("s1", false, 500, t0 + 100);
    const opened = db.recordSourceOutcome("s1", false, 500, t0 + 200);
    expect(opened.consecutive_fails).toBe(3);
    expect(opened.circuit_open_until).toBeGreaterThan(t0 + 200);

    const recovered = db.recordSourceOutcome("s1", true, 120, t0 + 300);
    expect(recovered.consecutive_fails).toBe(0);
    expect(recovered.circuit_open_until).toBe(0);
    expect(recovered.ewma_ms).toBeLessThan(500);
    db.close();
  });

  it("stores and batch-queries depot_keys via WITHOUT ROWID index", () => {
    const db = AppDatabase.openInMemory();
    const key1 = "a".repeat(64);
    const key2 = "b".repeat(64);
    const count = db.replaceDepotKeys(
      "dk-1",
      [
        [1001, key1],
        [1002, key2],
      ],
      {
        etag: '"v1"',
        lastModified: "Mon, 01 Jan 2026 00:00:00 GMT",
        updatedAt: 42,
      },
    );
    expect(count).toBe(2);
    expect(db.getDepotKeyMeta("dk-1")).toEqual({
      source_id: "dk-1",
      etag: '"v1"',
      last_modified: "Mon, 01 Jan 2026 00:00:00 GMT",
      key_count: 2,
      updated_at: 42,
    });
    const res = db.getDepotKeysBatch("dk-1", [1001, 9999, 1002]);
    expect(res.get(1001)).toBe(key1);
    expect(res.get(1002)).toBe(key2);
    expect(res.has(9999)).toBe(false);
    // Large batch (> 24) exercises the json_each path
    const bigIds = Array.from({ length: 30 }, (_, i) => 1001 + i);
    const bigRes = db.getDepotKeysBatch("dk-1", bigIds);
    expect(bigRes.size).toBe(2);
    expect(bigRes.get(1001)).toBe(key1);
    expect(bigRes.get(1002)).toBe(key2);
    db.shrinkMemory();
    db.touchDepotKeyMeta("dk-1", 99);
    expect(db.getDepotKeyMeta("dk-1")?.updated_at).toBe(99);
    db.close();
  });

  it("handles metadata, install records, task history, and search history", () => {
    const db = AppDatabase.openInMemory();
    db.upsertMetadata({
      app_id: 730,
      name: "CS2",
      header_url: "https://example.com/730.jpg",
      short_description: "",
      release_date: "2023",
      dlcs: [{ app_id: 731, name: "Prime" }],
      updated_at: 1,
    });
    expect(db.getMetadataBatch([730]).get(730)?.name).toBe("CS2");

    db.upsertInstallRecord({
      app_id: 730,
      backend_id: "slsteam_moon",
      source_id: "api-valvex-r2",
      manifest_summary_json: "[]",
      installed_at: 1,
    });
    expect(db.getInstallSourcesForBackend("slsteam_moon").get(730)).toBe(
      "api-valvex-r2",
    );

    for (let i = 0; i < 25; i++) {
      db.recordSearchHistory(`query-${i}`);
    }
    expect(db.listSearchHistory(50)).toHaveLength(20);
    db.clearSearchHistory();
    expect(db.listSearchHistory(50)).toEqual([]);

    for (let i = 0; i < 5; i++) {
      db.upsertTaskHistory({
        id: `t-${i}`,
        app_id: 100 + i,
        game_name: `G${i}`,
        action: "install",
        stage: "completed",
        status: "succeeded",
        message: "ok",
        created_at: i,
        finished_at: i + 1,
      });
    }
    db.pruneTaskHistory(2);
    expect(db.listTaskHistory(10).map((t) => t.id)).toEqual(["t-4", "t-3"]);
    db.close();
  });
});
