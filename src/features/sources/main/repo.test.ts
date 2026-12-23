import { describe, expect, test } from "bun:test";
import { SqliteConnection } from "@shared/main/sqlite.ts";
import type { SourceConfig } from "@shared/types/index.ts";
import { type DefaultSourceSeed, SourcesRepo } from "./repo.ts";

function source(overrides: Partial<DefaultSourceSeed> = {}): DefaultSourceSeed {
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
    since: 1,
    ...overrides,
  };
}

describe("SourcesRepo incremental migration and seeding", () => {
  test("adds new columns to a legacy sources table without losing rows", () => {
    const conn = SqliteConnection.openInMemory();
    conn.exec(`
      CREATE TABLE sources (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        enabled INTEGER NOT NULL,
        priority INTEGER NOT NULL,
        repo_or_url TEXT NOT NULL,
        api_key TEXT,
        branch_template TEXT,
        is_builtin INTEGER NOT NULL DEFAULT 0
      );
      INSERT INTO sources (id, name, kind, enabled, priority, repo_or_url, api_key, branch_template, is_builtin)
      VALUES ('legacy', 'Legacy Source', 'http_api', 1, 25, 'https://legacy.example/{appid}.zip', NULL, NULL, 1);
    `);
    const repo = new SourcesRepo(conn);
    const rows = repo.listSources();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: "legacy",
      name: "Legacy Source",
      priority: 25,
      headers: {},
      adapter: "auto",
      index_url: null,
    });
    conn.close();
  });

  test("persists headers, adapter, and index_url", () => {
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    repo.upsertSource(
      source({
        id: "custom-headers",
        headers: { Authorization: "Bearer {apikey}" },
        adapter: "hydrator",
        index_url: "https://example.com/map.json",
      }),
    );
    expect(repo.listSources()[0]).toMatchObject({
      headers: { Authorization: "Bearer {apikey}" },
      adapter: "hydrator",
      index_url: "https://example.com/map.json",
    });
    conn.close();
  });

  test("seeds all defaults on an empty database and supports revisioned additions", () => {
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    const defaults: DefaultSourceSeed[] = [
      source({ id: "old", since: 1 }),
      source({ id: "new-a", since: 2, priority: 20 }),
      source({ id: "new-b", since: 2, priority: 30, enabled: false }),
    ];
    repo.syncBuiltinDefaults(defaults, 2);
    expect(repo.listSources().map((entry) => entry.id)).toEqual([
      "old",
      "new-a",
      "new-b",
    ]);
    expect(
      repo.listSources().find((entry) => entry.id === "new-b")?.enabled,
    ).toBe(false);

    const existing = repo.listSources().find((entry) => entry.id === "old");
    if (!existing) throw new Error("missing old source");
    repo.upsertSource(
      { ...existing, name: "Renamed", enabled: false, priority: 99 },
      true,
    );
    repo.syncBuiltinDefaults(defaults, 2);
    const renamed = repo.listSources().find((entry) => entry.id === "old");
    expect(renamed).toMatchObject({
      name: "Renamed",
      enabled: false,
      priority: 99,
    });

    repo.syncBuiltinDefaults(
      [...defaults, source({ id: "new-c", since: 3, priority: 40 })],
      3,
    );
    expect(repo.listSources().map((entry) => entry.id)).toContain("new-c");
    expect(repo.listSources().find((entry) => entry.id === "old")?.name).toBe(
      "Renamed",
    );
    conn.close();
  });

  test("treats a populated revision-less database as revision 1 and only adds newer defaults", () => {
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    repo.upsertSource(source({ id: "legacy", name: "Legacy" }), true);
    const defaults: DefaultSourceSeed[] = [
      source({ id: "legacy", since: 1 }),
      source({ id: "current", since: 2, priority: 20 }),
    ];
    repo.syncBuiltinDefaults(defaults, 2);
    expect(repo.listSources().map((entry) => entry.id)).toEqual([
      "legacy",
      "current",
    ]);
    conn.close();
  });

  test("disables deprecated built-in sources on revision upgrade without touching custom sources", () => {
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    repo.upsertSource(
      source({ id: "deprecated-builtin", enabled: true }),
      true,
    );
    repo.upsertSource(source({ id: "user-custom", enabled: true }), false);
    repo.syncBuiltinDefaults(
      [source({ id: "new-rev3", since: 3, priority: 20 })],
      3,
      ["deprecated-builtin", "user-custom"],
    );
    const byId = new Map(repo.listSources().map((s) => [s.id, s]));
    expect(byId.get("deprecated-builtin")?.enabled).toBe(false);
    expect(byId.get("user-custom")?.enabled).toBe(true);
    expect(byId.get("new-rev3")?.enabled).toBe(true);
    conn.close();
  });

  test("replaces sources and records revision on reset", () => {
    const conn = SqliteConnection.openInMemory();
    const repo = new SourcesRepo(conn);
    repo.upsertSource(source({ id: "custom", name: "Custom" }), false);
    const defaults = [source({ id: "builtin", since: 2 })];
    repo.resetBuiltinSources(defaults, 2);
    expect(repo.listSources().map((entry: SourceConfig) => entry.id)).toEqual([
      "builtin",
    ]);
    repo.syncBuiltinDefaults(defaults, 2);
    expect(repo.listSources()).toHaveLength(1);
    conn.close();
  });
});
