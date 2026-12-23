import type { SqliteConnection } from "@shared/main/sqlite.ts";
import type {
  SourceAdapter,
  SourceConfig,
  SourceKind,
} from "@shared/types/index.ts";
import { SOURCE_ADAPTERS } from "@shared/types/index.ts";
import {
  type DepotKeyMeta,
  type DepotKeyMetaInput,
  DepotKeyRepo,
} from "./depotKeyRepo.ts";
import { SourceHealthRepo } from "./healthRepo.ts";
import { ensureSourcesSchema } from "./schema.ts";

export type { DepotKeyMeta, DepotKeyMetaInput };

interface RawSourceRow {
  id: string;
  name: string;
  kind: string;
  enabled: number;
  priority: number;
  repo_or_url: string;
  api_key: string | null;
  branch_template: string | null;
  headers_json: string | null;
  adapter: string | null;
  index_url: string | null;
}

export interface DefaultSourceSeed extends SourceConfig {
  since?: number;
}

function parseSourceHeaders(raw: string | null): Record<string, string> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {};
    }
    const headers: Record<string, string> = {};
    for (const [name, value] of Object.entries(parsed)) {
      if (typeof value === "string") headers[name] = value;
    }
    return headers;
  } catch {
    return {};
  }
}

function parseSourceAdapter(raw: string | null): SourceAdapter {
  return SOURCE_ADAPTERS.includes(raw as SourceAdapter)
    ? (raw as SourceAdapter)
    : "auto";
}

function mapSourceRow(row: RawSourceRow): SourceConfig {
  return {
    id: row.id,
    name: row.name,
    kind: (row.kind === "http_api" ? "http_api" : "git_hub_repo") as SourceKind,
    enabled: row.enabled !== 0,
    priority: row.priority,
    repo_or_url: row.repo_or_url,
    api_key: row.api_key,
    branch_template: row.branch_template,
    headers: parseSourceHeaders(row.headers_json),
    adapter: parseSourceAdapter(row.adapter),
    index_url: row.index_url,
  };
}

export class SourcesRepo {
  private readonly conn: SqliteConnection;
  private readonly depotKeys: DepotKeyRepo;
  private readonly health: SourceHealthRepo;

  constructor(conn: SqliteConnection) {
    this.conn = conn;
    this.depotKeys = new DepotKeyRepo(conn);
    this.health = new SourceHealthRepo(conn);
    ensureSourcesSchema(conn);
  }

  listSources(): SourceConfig[] {
    return this.conn
      .all<RawSourceRow>(
        "SELECT id, name, kind, enabled, priority, repo_or_url, api_key, branch_template, headers_json, adapter, index_url FROM sources ORDER BY priority ASC, id ASC",
      )
      .map(mapSourceRow);
  }

  seedSourcesIfEmpty(defaults: SourceConfig[]): void {
    const count =
      this.conn.get<{ count: number }>("SELECT COUNT(*) AS count FROM sources")
        ?.count ?? 0;
    if (count > 0 || !defaults.length) return;
    this.conn.transaction(() => {
      for (const source of defaults) this.writeSourceRow(source, true);
    });
  }

  private getCatalogRevision(): number | null {
    const row = this.conn.get<{ value: string }>(
      "SELECT value FROM source_catalog_meta WHERE key = 'defaults_revision'",
    );
    if (!row) return null;
    const parsed = Number.parseInt(row.value, 10);
    return Number.isFinite(parsed) ? parsed : null;
  }

  private setCatalogRevision(revision: number): void {
    this.conn.run(
      "INSERT OR REPLACE INTO source_catalog_meta (key, value) VALUES ('defaults_revision', ?)",
      String(revision),
    );
  }

  syncBuiltinDefaults(
    defaults: DefaultSourceSeed[],
    revision: number,
    deprecatedIds: readonly string[] = [],
  ): void {
    if (!defaults.length) return;
    this.conn.transaction(() => {
      const count =
        this.conn.get<{ count: number }>(
          "SELECT COUNT(*) AS count FROM sources",
        )?.count ?? 0;
      if (count === 0) {
        for (const source of defaults) this.writeSourceRow(source, true);
        this.setCatalogRevision(revision);
        return;
      }
      const storedRevision = this.getCatalogRevision() ?? 1;
      if (storedRevision >= revision) return;
      const existingIds = new Set(
        this.listSources().map((source) => source.id),
      );
      for (const source of defaults) {
        if (
          (source.since ?? 1) > storedRevision &&
          !existingIds.has(source.id)
        ) {
          this.writeSourceRow(source, true);
        }
      }
      for (const deprecatedId of deprecatedIds) {
        this.conn.run(
          "UPDATE sources SET enabled = 0 WHERE id = ? AND is_builtin = 1",
          deprecatedId,
        );
      }
      this.setCatalogRevision(revision);
    });
  }

  private writeSourceRow(source: SourceConfig, isBuiltin: boolean): void {
    this.conn.run(
      "INSERT OR REPLACE INTO sources (id, name, kind, enabled, priority, repo_or_url, api_key, branch_template, headers_json, adapter, index_url, is_builtin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      source.id,
      source.name,
      source.kind,
      source.enabled ? 1 : 0,
      source.priority,
      source.repo_or_url,
      source.api_key,
      source.branch_template,
      JSON.stringify(source.headers ?? {}),
      source.adapter ?? "auto",
      source.index_url ?? null,
      isBuiltin ? 1 : 0,
    );
  }

  upsertSource(source: SourceConfig, isBuiltin = false): SourceConfig[] {
    this.writeSourceRow(source, isBuiltin);
    return this.listSources();
  }

  removeSource(sourceId: string): SourceConfig[] {
    this.conn.transaction(() => {
      this.conn.run("DELETE FROM sources WHERE id = ?", sourceId);
      this.conn.run("DELETE FROM source_health WHERE source_id = ?", sourceId);
      this.conn.run("DELETE FROM depot_keys WHERE source_id = ?", sourceId);
      this.conn.run("DELETE FROM depot_key_meta WHERE source_id = ?", sourceId);
    });
    return this.listSources();
  }

  toggleSource(sourceId: string, enabled: boolean): SourceConfig[] {
    this.conn.run(
      "UPDATE sources SET enabled = ? WHERE id = ?",
      enabled ? 1 : 0,
      sourceId,
    );
    return this.listSources();
  }

  reorderSources(orderedIds: string[]): SourceConfig[] {
    const rankById = new Map(orderedIds.map((id, index) => [id, index]));
    const sorted = this.listSources().sort(
      (a, b) =>
        (rankById.get(a.id) ?? Number.MAX_SAFE_INTEGER) -
          (rankById.get(b.id) ?? Number.MAX_SAFE_INTEGER) ||
        a.priority - b.priority,
    );
    this.conn.transaction(() => {
      sorted.forEach((source, index) => {
        this.conn.run(
          "UPDATE sources SET priority = ? WHERE id = ?",
          (index + 1) * 10,
          source.id,
        );
      });
    });
    return this.listSources();
  }

  moveSource(sourceId: string, delta: number): SourceConfig[] {
    const ids = this.listSources().map((source) => source.id);
    const currentIndex = ids.indexOf(sourceId);
    const targetIndex = Math.max(
      0,
      Math.min(ids.length - 1, currentIndex + delta),
    );
    if (currentIndex === -1 || targetIndex === currentIndex) {
      return this.listSources();
    }
    ids.splice(targetIndex, 0, ...ids.splice(currentIndex, 1));
    return this.reorderSources(ids);
  }

  resetBuiltinSources(
    defaults: DefaultSourceSeed[],
    revision?: number,
  ): SourceConfig[] {
    this.conn.transaction(() => {
      this.conn.exec("DELETE FROM sources; DELETE FROM source_health;");
      for (const source of defaults) this.writeSourceRow(source, true);
      if (revision !== undefined) this.setCatalogRevision(revision);
    });
    return this.listSources();
  }

  recordSourceOutcome = (
    sourceId: string,
    ok: boolean,
    rawLatencyMs: number,
    now?: number,
  ) => this.health.recordOutcome(sourceId, ok, rawLatencyMs, now);

  listSourceHealth = () => this.health.list();

  getDepotKeyMeta = (sourceId: string) => this.depotKeys.getMeta(sourceId);
  touchDepotKeyMeta = (sourceId: string, updatedAt?: number) =>
    this.depotKeys.touchMeta(sourceId, updatedAt);
  replaceDepotKeys = (
    sourceId: string,
    entries: Iterable<[number, string]>,
    meta: DepotKeyMetaInput,
  ) => this.depotKeys.replace(sourceId, entries, meta);
  replaceDepotKeysAsync = (
    sourceId: string,
    batches: AsyncIterable<[number, string][]>,
    meta: DepotKeyMetaInput,
  ) => this.depotKeys.replaceAsync(sourceId, batches, meta);
  getDepotKeysBatch = (sourceId: string, depotIds: number[]) =>
    this.depotKeys.getBatch(sourceId, depotIds);
}
