import type { SQLInputValue } from "node:sqlite";
import type { SqliteConnection } from "@shared/main/sqlite.ts";
import type {
  SourceAdapter,
  SourceConfig,
  SourceHealth,
  SourceKind,
} from "@shared/types/index.ts";
import { SOURCE_ADAPTERS } from "@shared/types/index.ts";

const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_BASE_MS = 300_000;
const SQL_BATCH_SIZE = 1000;
const MULTI_INSERT_CHUNK = 300;
const POINT_LOOKUP_THRESHOLD = 16;
const IN_BATCH_CHUNK = 64;
const IN_BATCH_SQL = `SELECT depot_id, decryption_key FROM depot_keys WHERE source_id = ? AND depot_id IN (${Array.from({ length: IN_BATCH_CHUNK }, () => "?").join(",")})`;

export interface DepotKeyMeta {
  source_id: string;
  etag: string | null;
  last_modified: string | null;
  key_count: number;
  updated_at: number;
}

export interface DepotKeyMetaInput {
  etag: string | null;
  lastModified: string | null;
  updatedAt: number;
}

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

function buildMultiInsertSql(
  table: string,
  cols: string,
  tuplePlaceholder: string,
  rowCount: number,
): string {
  const placeholders = Array.from(
    { length: rowCount },
    () => tuplePlaceholder,
  ).join(",");
  return `INSERT OR REPLACE INTO ${table} (${cols}) VALUES ${placeholders}`;
}

export class SourcesRepo {
  private readonly conn: SqliteConnection;

  constructor(conn: SqliteConnection) {
    this.conn = conn;
    conn.exec(`
      CREATE TABLE IF NOT EXISTS sources (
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
      CREATE TABLE IF NOT EXISTS source_health (
        source_id TEXT PRIMARY KEY,
        ewma_ms REAL NOT NULL DEFAULT 0,
        success_count INTEGER NOT NULL DEFAULT 0,
        fail_count INTEGER NOT NULL DEFAULT 0,
        consecutive_fails INTEGER NOT NULL DEFAULT 0,
        circuit_open_until INTEGER NOT NULL DEFAULT 0,
        last_checked_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS depot_keys (
        source_id TEXT NOT NULL,
        depot_id INTEGER NOT NULL,
        decryption_key TEXT NOT NULL,
        PRIMARY KEY (source_id, depot_id)
      ) WITHOUT ROWID;
      CREATE TABLE IF NOT EXISTS depot_key_meta (
        source_id TEXT PRIMARY KEY,
        etag TEXT,
        last_modified TEXT,
        key_count INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS source_catalog_meta (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
    this.ensureSourceColumns();
  }

  private ensureSourceColumns(): void {
    const columns = new Set(
      this.conn
        .all<{ name: string }>("PRAGMA table_info(sources)")
        .map((column) => column.name),
    );
    if (!columns.has("headers_json")) {
      this.conn.exec(
        "ALTER TABLE sources ADD COLUMN headers_json TEXT NOT NULL DEFAULT '{}'",
      );
    }
    if (!columns.has("adapter")) {
      this.conn.exec(
        "ALTER TABLE sources ADD COLUMN adapter TEXT NOT NULL DEFAULT 'auto'",
      );
    }
    if (!columns.has("index_url")) {
      this.conn.exec("ALTER TABLE sources ADD COLUMN index_url TEXT");
    }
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

  recordSourceOutcome(
    sourceId: string,
    ok: boolean,
    rawLatencyMs: number,
    now = Date.now(),
  ): SourceHealth {
    const prev = this.conn.get<SourceHealth>(
      "SELECT source_id, ewma_ms, success_count, fail_count, consecutive_fails, circuit_open_until, last_checked_at FROM source_health WHERE source_id = ?",
      sourceId,
    );
    const latencyMs = Math.max(0, Math.round(rawLatencyMs));
    const consecutiveFails = ok ? 0 : (prev?.consecutive_fails ?? 0) + 1;
    const circuitOpenUntil =
      ok || consecutiveFails < CIRCUIT_BREAKER_THRESHOLD
        ? 0
        : now +
          CIRCUIT_BREAKER_BASE_MS *
            Math.min(4, 2 ** (consecutiveFails - CIRCUIT_BREAKER_THRESHOLD));

    const next: SourceHealth = {
      source_id: sourceId,
      ewma_ms: prev?.ewma_ms
        ? Math.round(0.3 * latencyMs + 0.7 * prev.ewma_ms)
        : latencyMs,
      success_count: (prev?.success_count ?? 0) + (ok ? 1 : 0),
      fail_count: (prev?.fail_count ?? 0) + (ok ? 0 : 1),
      consecutive_fails: consecutiveFails,
      circuit_open_until: circuitOpenUntil,
      last_checked_at: now,
    };

    this.conn.run(
      "INSERT OR REPLACE INTO source_health (source_id, ewma_ms, success_count, fail_count, consecutive_fails, circuit_open_until, last_checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      next.source_id,
      next.ewma_ms,
      next.success_count,
      next.fail_count,
      next.consecutive_fails,
      next.circuit_open_until,
      next.last_checked_at,
    );
    return next;
  }

  listSourceHealth(): SourceHealth[] {
    return this.conn.all<SourceHealth>(
      "SELECT source_id, ewma_ms, success_count, fail_count, consecutive_fails, circuit_open_until, last_checked_at FROM source_health",
    );
  }

  getDepotKeyMeta(sourceId: string): DepotKeyMeta | null {
    return (
      this.conn.get<DepotKeyMeta>(
        "SELECT source_id, etag, last_modified, key_count, updated_at FROM depot_key_meta WHERE source_id = ?",
        sourceId,
      ) ?? null
    );
  }

  touchDepotKeyMeta(sourceId: string, updatedAt = Date.now()): void {
    this.conn.run(
      "UPDATE depot_key_meta SET updated_at = ? WHERE source_id = ?",
      updatedAt,
      sourceId,
    );
  }

  private saveDepotKeyMeta(
    sourceId: string,
    keyCount: number,
    meta: DepotKeyMetaInput,
  ): void {
    this.conn.run(
      "INSERT OR REPLACE INTO depot_key_meta (source_id, etag, last_modified, key_count, updated_at) VALUES (?, ?, ?, ?, ?)",
      sourceId,
      meta.etag,
      meta.lastModified,
      keyCount,
      meta.updatedAt,
    );
  }

  private bulkInsertDepotKeys(
    sourceId: string,
    rows: [number, string][],
  ): void {
    const fullSql = buildMultiInsertSql(
      "depot_keys",
      "source_id, depot_id, decryption_key",
      "(?, ?, ?)",
      MULTI_INSERT_CHUNK,
    );
    const fullStmt = this.conn.prepare(fullSql);
    let offset = 0;
    if (rows.length >= MULTI_INSERT_CHUNK) {
      const params: SQLInputValue[] = new Array(MULTI_INSERT_CHUNK * 3);
      for (let i = 0; i < MULTI_INSERT_CHUNK; i++) {
        params[i * 3] = sourceId;
      }
      while (offset + MULTI_INSERT_CHUNK <= rows.length) {
        for (let i = 0; i < MULTI_INSERT_CHUNK; i++) {
          const [depotId, key] = rows[offset + i];
          const base = i * 3;
          params[base + 1] = depotId;
          params[base + 2] = key;
        }
        fullStmt.run(...params);
        offset += MULTI_INSERT_CHUNK;
      }
    }
    const rem = rows.length - offset;
    if (rem > 0) {
      const remSql = buildMultiInsertSql(
        "depot_keys",
        "source_id, depot_id, decryption_key",
        "(?, ?, ?)",
        rem,
      );
      const params: SQLInputValue[] = new Array(rem * 3);
      for (let i = 0; i < rem; i++) {
        const [depotId, key] = rows[offset + i];
        const base = i * 3;
        params[base] = sourceId;
        params[base + 1] = depotId;
        params[base + 2] = key;
      }
      this.conn.prepareUncached(remSql).run(...params);
    }
  }

  replaceDepotKeys(
    sourceId: string,
    entries: Iterable<[number, string]>,
    meta: DepotKeyMetaInput,
  ): number {
    const list = Array.isArray(entries) ? entries : [...entries];
    return this.conn.transaction(() => {
      this.conn.run("DELETE FROM depot_keys WHERE source_id = ?", sourceId);
      if (list.length) this.bulkInsertDepotKeys(sourceId, list);
      this.saveDepotKeyMeta(sourceId, list.length, meta);
      return list.length;
    });
  }

  async replaceDepotKeysAsync(
    sourceId: string,
    batches: AsyncIterable<[number, string][]>,
    meta: DepotKeyMetaInput,
  ): Promise<number> {
    this.conn.exec(
      "CREATE TEMP TABLE IF NOT EXISTS _staging_dk (depot_id INTEGER PRIMARY KEY, decryption_key TEXT NOT NULL) WITHOUT ROWID; DELETE FROM _staging_dk;",
    );
    const fullSql = buildMultiInsertSql(
      "_staging_dk",
      "depot_id, decryption_key",
      "(?, ?)",
      MULTI_INSERT_CHUNK,
    );
    const fullStmt = this.conn.prepare(fullSql);
    const chunkParams: SQLInputValue[] = new Array(MULTI_INSERT_CHUNK * 2);
    try {
      let count = 0;
      for await (const batch of batches) {
        if (!batch.length) continue;
        this.conn.transaction(() => {
          let offset = 0;
          while (offset + MULTI_INSERT_CHUNK <= batch.length) {
            for (let i = 0; i < MULTI_INSERT_CHUNK; i++) {
              const [depotId, key] = batch[offset + i];
              chunkParams[i * 2] = depotId;
              chunkParams[i * 2 + 1] = key;
            }
            fullStmt.run(...chunkParams);
            offset += MULTI_INSERT_CHUNK;
          }
          const rem = batch.length - offset;
          if (rem > 0) {
            const params: SQLInputValue[] = new Array(rem * 2);
            for (let i = 0; i < rem; i++) {
              const [depotId, key] = batch[offset + i];
              params[i * 2] = depotId;
              params[i * 2 + 1] = key;
            }
            this.conn
              .prepareUncached(
                buildMultiInsertSql(
                  "_staging_dk",
                  "depot_id, decryption_key",
                  "(?, ?)",
                  rem,
                ),
              )
              .run(...params);
          }
          count += batch.length;
        });
      }
      this.conn.transaction(() => {
        this.conn.run("DELETE FROM depot_keys WHERE source_id = ?", sourceId);
        this.conn.run(
          "INSERT OR REPLACE INTO depot_keys (source_id, depot_id, decryption_key) SELECT ?, depot_id, decryption_key FROM _staging_dk",
          sourceId,
        );
        this.saveDepotKeyMeta(sourceId, count, meta);
      });
      return count;
    } finally {
      this.conn.exec("DELETE FROM _staging_dk;");
    }
  }

  getDepotKeysBatch(sourceId: string, depotIds: number[]): Map<number, string> {
    const result = new Map<number, string>();
    const total = depotIds.length;
    if (!total) return result;
    if (total <= POINT_LOOKUP_THRESHOLD) {
      const stmt = this.conn.prepare(
        "SELECT decryption_key FROM depot_keys WHERE source_id = ? AND depot_id = ?",
      );
      for (let i = 0; i < total; i++) {
        const depotId = depotIds[i];
        const row = stmt.get(sourceId, depotId) as
          | { decryption_key: string }
          | undefined;
        if (row) result.set(depotId, row.decryption_key);
      }
      return result;
    }
    if (total <= 256) {
      const stmt = this.conn.prepare(IN_BATCH_SQL);
      const params: SQLInputValue[] = new Array(IN_BATCH_CHUNK + 1);
      params[0] = sourceId;
      for (let offset = 0; offset < total; offset += IN_BATCH_CHUNK) {
        const count = Math.min(IN_BATCH_CHUNK, total - offset);
        const padId = depotIds[offset];
        for (let i = 0; i < count; i++) params[i + 1] = depotIds[offset + i];
        for (let i = count; i < IN_BATCH_CHUNK; i++) params[i + 1] = padId;
        const rows = stmt.all(...params) as {
          depot_id: number;
          decryption_key: string;
        }[];
        for (let i = 0; i < rows.length; i++) {
          result.set(rows[i].depot_id, rows[i].decryption_key);
        }
      }
      return result;
    }
    for (let i = 0; i < total; i += SQL_BATCH_SIZE) {
      const slice = depotIds.slice(i, i + SQL_BATCH_SIZE);
      const rows = this.conn.all<{ depot_id: number; decryption_key: string }>(
        "SELECT depot_id, decryption_key FROM depot_keys WHERE source_id = ? AND depot_id IN (SELECT value FROM json_each(?))",
        sourceId,
        JSON.stringify(slice),
      );
      for (const row of rows) result.set(row.depot_id, row.decryption_key);
    }
    return result;
  }
}
