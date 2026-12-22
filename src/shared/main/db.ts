import fs from "node:fs";
import path from "node:path";
import {
  DatabaseSync,
  type SQLInputValue,
  type StatementSync,
} from "node:sqlite";
import {
  type AppConfig,
  BACKEND_IDS,
  type BackendId,
  type CachedDlc,
  LANGUAGES,
  type Language,
  type SettingsPatch,
  type SettingsStrKey,
  type SourceConfig,
  type SourceHealth,
  type SourceKind,
  type StoreGameDetail,
} from "../types/index.ts";
import { AppError, formatError } from "./error.ts";
import { defaultExportDir } from "./paths.ts";

const SETTINGS_STRING_KEYS: readonly SettingsStrKey[] = [
  "steam_path_override",
  "greenluma_dir",
  "export_dir",
  "proxy_url",
  "github_mirror",
  "github_token",
];

const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_BASE_MS = 300_000;
const SQL_BATCH_SIZE = 1000;
const POINT_LOOKUP_THRESHOLD = 24;

export type CachedGameMetadata = StoreGameDetail & { updated_at: number };

export interface InstallRecord {
  app_id: number;
  backend_id: string;
  source_id: string;
  manifest_summary_json: string;
  installed_at: number;
}

export interface TaskHistoryRecord {
  id: string;
  app_id: number;
  game_name: string;
  action: string;
  stage: string;
  status: string;
  message: string;
  created_at: number;
  finished_at: number | null;
}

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

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);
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
CREATE TABLE IF NOT EXISTS game_metadata (
  app_id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  header_url TEXT NOT NULL,
  short_description TEXT NOT NULL DEFAULT '',
  release_date TEXT NOT NULL DEFAULT '',
  dlcs_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS install_records (
  app_id INTEGER NOT NULL,
  backend_id TEXT NOT NULL,
  source_id TEXT NOT NULL,
  manifest_summary_json TEXT NOT NULL DEFAULT '{}',
  installed_at INTEGER NOT NULL,
  PRIMARY KEY (app_id, backend_id)
);
CREATE INDEX IF NOT EXISTS idx_install_records_backend ON install_records(backend_id);
CREATE TABLE IF NOT EXISTS task_history (
  id TEXT PRIMARY KEY,
  app_id INTEGER NOT NULL,
  game_name TEXT NOT NULL,
  action TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'completed',
  status TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  finished_at INTEGER
);
CREATE INDEX IF NOT EXISTS idx_task_history_created_at ON task_history(created_at DESC);
CREATE TABLE IF NOT EXISTS search_history (
  query TEXT PRIMARY KEY,
  updated_at INTEGER NOT NULL
);
`;

interface RawMetadataRow {
  app_id: number;
  name: string;
  header_url: string;
  short_description: string;
  release_date: string;
  dlcs_json: string;
  updated_at: number;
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
}

function mapMetadataRow(row: RawMetadataRow): CachedGameMetadata {
  return {
    app_id: row.app_id,
    name: row.name,
    header_url: row.header_url,
    short_description: row.short_description,
    release_date: row.release_date,
    dlcs:
      row.dlcs_json && row.dlcs_json !== "[]"
        ? (JSON.parse(row.dlcs_json) as CachedDlc[])
        : [],
    updated_at: row.updated_at,
  };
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
  };
}

function defaultBackendForPlatform(): BackendId {
  if (process.platform === "linux") return "slsteam_moon";
  if (process.platform === "win32") return "lua_plugin";
  return "manual_export";
}

export class AppDatabase {
  private readonly db: DatabaseSync;
  private readonly statementCache = new Map<string, StatementSync>();

  private constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(SCHEMA_SQL);
  }

  static open(filePath: string): AppDatabase {
    try {
      const parentDir = path.dirname(filePath);
      if (parentDir && parentDir !== ".") {
        fs.mkdirSync(parentDir, { recursive: true });
      }
      const db = new DatabaseSync(filePath);
      db.exec(
        "PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL;PRAGMA temp_store=MEMORY;PRAGMA cache_size=-2000;PRAGMA mmap_size=8388608;PRAGMA busy_timeout=5000;",
      );
      return new AppDatabase(db);
    } catch (error) {
      throw AppError.database(formatError(error));
    }
  }

  static openInMemory(): AppDatabase {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA temp_store=MEMORY;PRAGMA cache_size=-4000;");
    return new AppDatabase(db);
  }

  static nowTs = () => Math.floor(Date.now() / 1000);

  shrinkMemory(): void {
    try {
      this.db.exec("PRAGMA shrink_memory;");
    } catch {}
  }

  close(): void {
    this.statementCache.clear();
    try {
      this.db.exec("PRAGMA optimize;PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {}
    this.db.close();
  }

  private prepare(sql: string): StatementSync {
    let stmt = this.statementCache.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this.statementCache.set(sql, stmt);
    }
    return stmt;
  }

  private run(sql: string, ...params: SQLInputValue[]): void {
    this.prepare(sql).run(...params);
  }

  private get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.prepare(sql).get(...params) as unknown as T | undefined;
  }

  private all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.prepare(sql).all(...params) as unknown as T[];
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (error) {
      this.db.exec("ROLLBACK");
      throw error;
    }
  }

  private setSetting(key: string, value: unknown): void {
    this.run(
      "INSERT OR REPLACE INTO app_settings (key, value_json) VALUES (?, ?)",
      key,
      JSON.stringify(value),
    );
  }

  // ---- Settings & App Config ----

  loadConfig(getDefaultSources: () => SourceConfig[]): AppConfig {
    this.seedSourcesIfEmpty(getDefaultSources());
    const settings = new Map<string, unknown>(
      this.all<{ key: string; value_json: string }>(
        "SELECT key, value_json FROM app_settings",
      ).map((row) => [row.key, JSON.parse(row.value_json)]),
    );
    const readString = (key: string, fallback: string | null = null) => {
      const value = settings.get(key);
      return typeof value === "string" ? value : fallback;
    };
    const rawBackend = settings.get("active_backend");
    const rawLanguage = settings.get("language");
    const rawDarkTheme = settings.get("dark_theme");

    return {
      active_backend:
        typeof rawBackend === "string" &&
        (BACKEND_IDS as readonly string[]).includes(rawBackend)
          ? (rawBackend as BackendId)
          : defaultBackendForPlatform(),
      steam_path_override: readString("steam_path_override"),
      greenluma_dir: readString("greenluma_dir"),
      export_dir: readString("export_dir", defaultExportDir()),
      proxy_url: readString("proxy_url"),
      github_mirror: readString("github_mirror"),
      github_token: readString("github_token"),
      language:
        typeof rawLanguage === "string" &&
        (LANGUAGES as readonly string[]).includes(rawLanguage)
          ? (rawLanguage as Language)
          : "zh-cn",
      dark_theme: typeof rawDarkTheme === "boolean" ? rawDarkTheme : true,
      sources: this.listSources(),
    };
  }

  saveSettingsPatch(patch: SettingsPatch): void {
    this.transaction(() => {
      for (const key of SETTINGS_STRING_KEYS) {
        this.setSetting(key, patch[key].trim() || null);
      }
      this.setSetting("dark_theme", patch.dark_theme);
      this.setSetting("language", patch.language);
    });
  }

  setActiveBackend(backendId: BackendId): void {
    this.setSetting("active_backend", backendId);
  }

  // ---- Manifest Sources & Health ----

  listSources(): SourceConfig[] {
    return this.all<RawSourceRow>(
      "SELECT id, name, kind, enabled, priority, repo_or_url, api_key, branch_template FROM sources ORDER BY priority ASC, id ASC",
    ).map(mapSourceRow);
  }

  seedSourcesIfEmpty(defaults: SourceConfig[]): void {
    const count =
      this.get<{ count: number }>("SELECT COUNT(*) AS count FROM sources")
        ?.count ?? 0;
    if (count > 0 || !defaults.length) return;
    this.transaction(() => {
      for (const source of defaults) this.writeSourceRow(source, true);
    });
  }

  private writeSourceRow(source: SourceConfig, isBuiltin: boolean): void {
    this.run(
      "INSERT OR REPLACE INTO sources (id, name, kind, enabled, priority, repo_or_url, api_key, branch_template, is_builtin) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      source.id,
      source.name,
      source.kind,
      source.enabled ? 1 : 0,
      source.priority,
      source.repo_or_url,
      source.api_key,
      source.branch_template,
      isBuiltin ? 1 : 0,
    );
  }

  upsertSource(source: SourceConfig, isBuiltin = false): SourceConfig[] {
    this.writeSourceRow(source, isBuiltin);
    return this.listSources();
  }

  removeSource(sourceId: string): SourceConfig[] {
    this.transaction(() => {
      this.run("DELETE FROM sources WHERE id = ?", sourceId);
      this.run("DELETE FROM source_health WHERE source_id = ?", sourceId);
      this.run("DELETE FROM depot_keys WHERE source_id = ?", sourceId);
      this.run("DELETE FROM depot_key_meta WHERE source_id = ?", sourceId);
    });
    return this.listSources();
  }

  toggleSource(sourceId: string, enabled: boolean): SourceConfig[] {
    this.run(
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
    this.transaction(() => {
      sorted.forEach((source, index) => {
        this.run(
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

  resetBuiltinSources(defaults: SourceConfig[]): SourceConfig[] {
    this.transaction(() => {
      this.db.exec("DELETE FROM sources; DELETE FROM source_health;");
      for (const source of defaults) this.writeSourceRow(source, true);
    });
    return this.listSources();
  }

  recordSourceOutcome(
    sourceId: string,
    ok: boolean,
    rawLatencyMs: number,
    now = Date.now(),
  ): SourceHealth {
    const prev = this.get<SourceHealth>(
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

    this.run(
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
    return this.all<SourceHealth>(
      "SELECT source_id, ewma_ms, success_count, fail_count, consecutive_fails, circuit_open_until, last_checked_at FROM source_health",
    );
  }

  // ---- Depot Key Index ----

  getDepotKeyMeta(sourceId: string): DepotKeyMeta | null {
    return (
      this.get<DepotKeyMeta>(
        "SELECT source_id, etag, last_modified, key_count, updated_at FROM depot_key_meta WHERE source_id = ?",
        sourceId,
      ) ?? null
    );
  }

  touchDepotKeyMeta(sourceId: string, updatedAt = Date.now()): void {
    this.run(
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
    this.run(
      "INSERT OR REPLACE INTO depot_key_meta (source_id, etag, last_modified, key_count, updated_at) VALUES (?, ?, ?, ?, ?)",
      sourceId,
      meta.etag,
      meta.lastModified,
      keyCount,
      meta.updatedAt,
    );
  }

  replaceDepotKeys(
    sourceId: string,
    entries: Iterable<[number, string]>,
    meta: DepotKeyMetaInput,
  ): number {
    return this.transaction(() => {
      this.run("DELETE FROM depot_keys WHERE source_id = ?", sourceId);
      let count = 0;
      for (const [depotId, decryptionKey] of entries) {
        this.run(
          "INSERT OR REPLACE INTO depot_keys (source_id, depot_id, decryption_key) VALUES (?, ?, ?)",
          sourceId,
          depotId,
          decryptionKey,
        );
        count++;
      }
      this.saveDepotKeyMeta(sourceId, count, meta);
      return count;
    });
  }

  async replaceDepotKeysAsync(
    sourceId: string,
    batches: AsyncIterable<[number, string][]>,
    meta: DepotKeyMetaInput,
  ): Promise<number> {
    this.db.exec(
      "CREATE TEMP TABLE IF NOT EXISTS _staging_dk (depot_id INTEGER PRIMARY KEY, decryption_key TEXT NOT NULL) WITHOUT ROWID; DELETE FROM _staging_dk;",
    );
    try {
      let count = 0;
      for await (const batch of batches) {
        if (!batch.length) continue;
        this.transaction(() => {
          for (const [depotId, decryptionKey] of batch) {
            this.run(
              "INSERT OR REPLACE INTO _staging_dk (depot_id, decryption_key) VALUES (?, ?)",
              depotId,
              decryptionKey,
            );
            count++;
          }
        });
      }
      this.transaction(() => {
        this.run("DELETE FROM depot_keys WHERE source_id = ?", sourceId);
        this.run(
          "INSERT OR REPLACE INTO depot_keys (source_id, depot_id, decryption_key) SELECT ?, depot_id, decryption_key FROM _staging_dk",
          sourceId,
        );
        this.saveDepotKeyMeta(sourceId, count, meta);
      });
      return count;
    } finally {
      try {
        this.db.exec("DELETE FROM _staging_dk;");
      } catch {}
    }
  }

  getDepotKeysBatch(sourceId: string, depotIds: number[]): Map<number, string> {
    const result = new Map<number, string>();
    if (!depotIds.length) return result;
    if (depotIds.length <= POINT_LOOKUP_THRESHOLD) {
      for (const depotId of depotIds) {
        const row = this.get<{ decryption_key: string }>(
          "SELECT decryption_key FROM depot_keys WHERE source_id = ? AND depot_id = ?",
          sourceId,
          depotId,
        );
        if (row) result.set(depotId, row.decryption_key);
      }
      return result;
    }
    for (let i = 0; i < depotIds.length; i += SQL_BATCH_SIZE) {
      const slice = depotIds.slice(i, i + SQL_BATCH_SIZE);
      const rows = this.all<{ depot_id: number; decryption_key: string }>(
        "SELECT depot_id, decryption_key FROM depot_keys WHERE source_id = ? AND depot_id IN (SELECT value FROM json_each(?))",
        sourceId,
        JSON.stringify(slice),
      );
      for (const row of rows) result.set(row.depot_id, row.decryption_key);
    }
    return result;
  }

  // ---- Game Metadata, Install Records, Task & Search History ----

  upsertMetadata(meta: CachedGameMetadata): void {
    this.run(
      "INSERT OR REPLACE INTO game_metadata (app_id, name, header_url, short_description, release_date, dlcs_json, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
      meta.app_id,
      meta.name,
      meta.header_url,
      meta.short_description,
      meta.release_date,
      JSON.stringify(meta.dlcs),
      meta.updated_at,
    );
  }

  getMetadata(appId: number): CachedGameMetadata | null {
    const row = this.get<RawMetadataRow>(
      "SELECT app_id, name, header_url, short_description, release_date, dlcs_json, updated_at FROM game_metadata WHERE app_id = ?",
      appId,
    );
    return row ? mapMetadataRow(row) : null;
  }

  getMetadataBatch(appIds: number[]): Map<number, CachedGameMetadata> {
    const result = new Map<number, CachedGameMetadata>();
    for (let i = 0; i < appIds.length; i += SQL_BATCH_SIZE) {
      const slice = appIds.slice(i, i + SQL_BATCH_SIZE);
      const rows = this.all<RawMetadataRow>(
        "SELECT app_id, name, header_url, short_description, release_date, dlcs_json, updated_at FROM game_metadata WHERE app_id IN (SELECT value FROM json_each(?))",
        JSON.stringify(slice),
      );
      for (const row of rows) {
        const mapped = mapMetadataRow(row);
        result.set(mapped.app_id, mapped);
      }
    }
    return result;
  }

  upsertInstallRecord(record: InstallRecord): void {
    this.run(
      "INSERT OR REPLACE INTO install_records (app_id, backend_id, source_id, manifest_summary_json, installed_at) VALUES (?, ?, ?, ?, ?)",
      record.app_id,
      record.backend_id,
      record.source_id,
      record.manifest_summary_json,
      record.installed_at,
    );
  }

  getInstallSourcesForBackend(backendId: string): Map<number, string> {
    return new Map(
      this.all<{ app_id: number; source_id: string }>(
        "SELECT app_id, source_id FROM install_records WHERE backend_id = ?",
        backendId,
      ).map((row) => [row.app_id, row.source_id]),
    );
  }

  deleteInstallRecord(appId: number, backendId: string): void {
    this.run(
      "DELETE FROM install_records WHERE app_id = ? AND backend_id = ?",
      appId,
      backendId,
    );
  }

  upsertTaskHistory(record: TaskHistoryRecord): void {
    this.run(
      "INSERT OR REPLACE INTO task_history (id, app_id, game_name, action, stage, status, message, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      record.id,
      record.app_id,
      record.game_name,
      record.action,
      record.stage,
      record.status,
      record.message,
      record.created_at,
      record.finished_at,
    );
  }

  pruneTaskHistory(keepCount: number): void {
    this.run(
      "DELETE FROM task_history WHERE id NOT IN (SELECT id FROM task_history ORDER BY created_at DESC LIMIT ?)",
      Math.max(1, keepCount),
    );
  }

  listTaskHistory(limit: number): TaskHistoryRecord[] {
    return this.all<TaskHistoryRecord>(
      "SELECT id, app_id, game_name, action, stage, status, message, created_at, finished_at FROM task_history ORDER BY created_at DESC LIMIT ?",
      Math.min(limit, 100),
    );
  }

  recordSearchHistory(rawQuery: string): void {
    const query = rawQuery.trim();
    if (!query) return;
    this.transaction(() => {
      this.run(
        "INSERT OR REPLACE INTO search_history (query, updated_at) VALUES (?, ?)",
        query,
        AppDatabase.nowTs(),
      );
      this.run(
        "DELETE FROM search_history WHERE query NOT IN (SELECT query FROM search_history ORDER BY updated_at DESC LIMIT 20)",
      );
    });
  }

  listSearchHistory(limit: number): string[] {
    return this.all<{ query: string }>(
      "SELECT query FROM search_history ORDER BY updated_at DESC LIMIT ?",
      limit,
    ).map((row) => row.query);
  }

  clearSearchHistory(): void {
    this.db.exec("DELETE FROM search_history");
  }
}
