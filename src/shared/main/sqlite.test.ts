import { describe, expect, it } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DiscoverRepo } from "@features/discover/main/repo.ts";
import { LibraryRepo } from "@features/library/main/repo.ts";
import { SettingsRepo } from "@features/settings/main/repo.ts";
import { SourcesRepo } from "@features/sources/main/repo.ts";
import { TasksRepo } from "@features/tasks/main/repo.ts";
import type { SourceConfig } from "../types/index.ts";
import { DB_SCHEMA_VERSION, SqliteConnection } from "./sqlite.ts";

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
    headers: {},
    adapter: "auto",
    index_url: null,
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
    headers: {},
    adapter: "auto",
    index_url: null,
  },
];

describe("SqliteConnection & Feature Repositories", () => {
  it("resets outdated schema cleanly when user_version < DB_SCHEMA_VERSION", () => {
    const tmpFile = path.join(os.tmpdir(), `fs-reset-${Date.now()}.db`);
    try {
      const legacy = SqliteConnection.open(tmpFile);
      legacy.exec(
        "CREATE TABLE legacy_junk (id INTEGER); PRAGMA user_version = 1;",
      );
      legacy.close();

      const fresh = SqliteConnection.open(tmpFile);
      const version = fresh.get<{ user_version: number }>(
        "PRAGMA user_version",
      )?.user_version;
      const legacyTable = fresh.get<{ name: string }>(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='legacy_junk'",
      );
      expect(version).toBe(DB_SCHEMA_VERSION);
      expect(legacyTable).toBeUndefined();
      fresh.close();
    } finally {
      for (const suffix of ["", "-wal", "-shm"]) {
        fs.rmSync(`${tmpFile}${suffix}`, { force: true });
      }
    }
  });

  it("persists settings patch and active backend cleanly via SettingsRepo", () => {
    const conn = SqliteConnection.openInMemory();
    const settingsRepo = new SettingsRepo(conn);
    const sourcesRepo = new SourcesRepo(conn);
    sourcesRepo.syncBuiltinDefaults(sampleSources(), 1);

    const initial = settingsRepo.loadConfig(sourcesRepo.listSources());
    expect(initial.sources).toHaveLength(2);
    expect(initial.dark_theme).toBe(true);

    settingsRepo.saveSettingsPatch({
      steam_path_override: "  /opt/steam  ",
      greenluma_dir: "",
      export_dir: "/tmp/exports",
      proxy_url: "http://127.0.0.1:7890",
      github_mirror: "",
      github_token: "ghp_test",
      dark_theme: false,
      language: "en-us",
    });
    settingsRepo.setActiveBackend("manual_export");

    const loaded = settingsRepo.loadConfig(sourcesRepo.listSources());
    expect(loaded.steam_path_override).toBe("/opt/steam");
    expect(loaded.greenluma_dir).toBeNull();
    expect(loaded.export_dir).toBe("/tmp/exports");
    expect(loaded.proxy_url).toBe("http://127.0.0.1:7890");
    expect(loaded.github_mirror).toBeNull();
    expect(loaded.github_token).toBe("ghp_test");
    expect(loaded.dark_theme).toBe(false);
    expect(loaded.language).toBe("en-us");
    expect(loaded.active_backend).toBe("manual_export");
    conn.close();
  });

  it("manages sources lifecycle, reorder, move, reset, and health via SourcesRepo", () => {
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    repo.syncBuiltinDefaults(sampleSources(), 1);
    repo.upsertSource({
      id: "custom-1",
      name: "Custom",
      kind: "http_api",
      enabled: true,
      priority: 30,
      repo_or_url: "https://custom/{appid}.zip",
      api_key: "k",
      branch_template: null,
      headers: {},
      adapter: "auto",
      index_url: null,
    });
    expect(repo.listSources().map((s) => s.id)).toEqual([
      "src-a",
      "src-b",
      "custom-1",
    ]);

    repo.reorderSources(["custom-1", "src-b", "src-a"]);
    expect(repo.listSources().map((s) => s.id)).toEqual([
      "custom-1",
      "src-b",
      "src-a",
    ]);

    repo.moveSource("src-a", -1);
    expect(repo.listSources().map((s) => s.id)).toEqual([
      "custom-1",
      "src-a",
      "src-b",
    ]);

    repo.toggleSource("src-a", false);
    expect(repo.listSources().find((s) => s.id === "src-a")?.enabled).toBe(
      false,
    );

    repo.removeSource("custom-1");
    expect(repo.listSources()).toHaveLength(2);

    repo.resetBuiltinSources(sampleSources());
    expect(repo.listSources().map((s) => s.id)).toEqual(["src-a", "src-b"]);

    const t0 = 1_000_000;
    repo.recordSourceOutcome("s1", false, 500, t0);
    repo.recordSourceOutcome("s1", false, 500, t0 + 100);
    const opened = repo.recordSourceOutcome("s1", false, 500, t0 + 200);
    expect(opened.consecutive_fails).toBe(3);
    expect(opened.circuit_open_until).toBeGreaterThan(t0 + 200);

    const recovered = repo.recordSourceOutcome("s1", true, 120, t0 + 300);
    expect(recovered.consecutive_fails).toBe(0);
    expect(recovered.circuit_open_until).toBe(0);
    expect(recovered.ewma_ms).toBeLessThan(500);
    conn.close();
  });

  it("stores and batch-queries depot_keys via multi-row WITHOUT ROWID index", () => {
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    const key1 = "a".repeat(64);
    const key2 = "b".repeat(64);
    const count = repo.replaceDepotKeys(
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
    expect(repo.getDepotKeyMeta("dk-1")).toEqual({
      source_id: "dk-1",
      etag: '"v1"',
      last_modified: "Mon, 01 Jan 2026 00:00:00 GMT",
      key_count: 2,
      updated_at: 42,
    });
    const res = repo.getDepotKeysBatch("dk-1", [1001, 9999, 1002]);
    expect(res.get(1001)).toBe(key1);
    expect(res.get(1002)).toBe(key2);
    expect(res.has(9999)).toBe(false);

    const bigIds = Array.from({ length: 30 }, (_, i) => 1001 + i);
    const bigRes = repo.getDepotKeysBatch("dk-1", bigIds);
    expect(bigRes.size).toBe(2);
    conn.shrinkMemory();
    repo.touchDepotKeyMeta("dk-1", 99);
    expect(repo.getDepotKeyMeta("dk-1")?.updated_at).toBe(99);
    conn.close();
  });

  it("handles metadata, install records, task history, and search history across domain repos", () => {
    const conn = SqliteConnection.openInMemory();
    const discoverRepo = new DiscoverRepo(conn);
    const libraryRepo = new LibraryRepo(conn);
    const tasksRepo = new TasksRepo(conn);

    discoverRepo.upsertMetadata({
      app_id: 730,
      name: "CS2",
      header_url: "https://example.com/730.jpg",
      short_description: "",
      release_date: "2023",
      dlcs: [{ app_id: 731, name: "Prime" }],
      updated_at: 1,
    });
    expect(discoverRepo.getMetadataBatch([730]).get(730)?.name).toBe("CS2");

    libraryRepo.upsertInstallRecord({
      app_id: 730,
      backend_id: "slsteam_moon",
      source_id: "api-valvex-r2",
      manifest_summary_json: "[]",
      installed_at: 1,
    });
    expect(
      libraryRepo.getInstallSourcesForBackend("slsteam_moon").get(730),
    ).toBe("api-valvex-r2");

    for (let i = 0; i < 25; i++) {
      discoverRepo.recordSearchHistory(`query-${i}`);
    }
    expect(discoverRepo.listSearchHistory(50)).toHaveLength(20);
    discoverRepo.clearSearchHistory();
    expect(discoverRepo.listSearchHistory(50)).toEqual([]);

    for (let i = 0; i < 5; i++) {
      tasksRepo.upsertTaskHistory({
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
    tasksRepo.pruneTaskHistory(2);
    expect(tasksRepo.listTaskHistory(10).map((t) => t.id)).toEqual([
      "t-4",
      "t-3",
    ]);
    conn.close();
  });
});
