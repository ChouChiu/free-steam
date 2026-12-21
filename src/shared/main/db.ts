import fs from "node:fs";
import path from "node:path";
import { DatabaseSync, type StatementSync } from "node:sqlite";
import {
  type AppConfig,
  BACKEND_IDS,
  type BackendId,
  type CachedDlc,
  LANGUAGES,
  type Language,
  type SettingsPatch,
  type SourceConfig,
  type SourceHealth,
  type SourceKind,
} from "../types/index.ts";
import { AppError, formatError } from "./error.ts";
import { defaultExportDir } from "./paths.ts";

const BATCH_QUERY_CHUNK = 1000;
const MAX_TASK_HISTORY = 100;
const EWMA_ALPHA = 0.3;
const CIRCUIT_THRESHOLD = 3;
const CIRCUIT_BASE_MS = 5 * 60_000;
const CIRCUIT_MAX_MULT = 4;

export interface CachedGameMetadata {
  app_id: number;
  name: string;
  header_url: string;
  short_description: string;
  release_date: string;
  dlcs: CachedDlc[];
  updated_at: number;
}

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
  is_builtin: number;
}

function defaultBackendForPlatform(): BackendId {
  if (process.platform === "linux") return "slsteam_moon";
  if (process.platform === "win32") return "lua_plugin";
  return "manual_export";
}

function mapMetadataRow(row: RawMetadataRow): CachedGameMetadata {
  const dlcs: CachedDlc[] =
    row.dlcs_json && row.dlcs_json !== "[]"
      ? (JSON.parse(row.dlcs_json) as CachedDlc[])
      : [];
  return {
    app_id: row.app_id,
    name: row.name,
    header_url: row.header_url,
    short_description: row.short_description,
    release_date: row.release_date,
    dlcs,
    updated_at: row.updated_at,
  };
}

function mapSourceRow(row: RawSourceRow): SourceConfig {
  return {
    id: row.id,
    name: row.name,
    kind: row.kind === "http_api" ? "http_api" : ("git_hub_repo" as SourceKind),
    enabled: row.enabled !== 0,
    priority: row.priority,
    repo_or_url: row.repo_or_url,
    api_key: row.api_key,
    branch_template: row.branch_template,
  };
}

function nonEmptyOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}

export class AppDatabase {
  private readonly db: DatabaseSync;
  private readonly stmtCache = new Map<string, StatementSync>();

  private constructor(db: DatabaseSync) {
    this.db = db;
    this.initSchema();
  }

  static open(filePath: string): AppDatabase {
    try {
      const parent = path.dirname(filePath);
      if (parent && parent !== ".") {
        fs.mkdirSync(parent, { recursive: true });
      }
      const db = new DatabaseSync(filePath);
      db.exec(
        `PRAGMA journal_mode = WAL;
         PRAGMA synchronous = NORMAL;
         PRAGMA temp_store = MEMORY;
         PRAGMA cache_size = -2000;
         PRAGMA mmap_size = 8388608;
         PRAGMA busy_timeout = 5000;`,
      );
      return new AppDatabase(db);
    } catch (err) {
      throw AppError.database(formatError(err));
    }
  }

  static openInMemory(): AppDatabase {
    const db = new DatabaseSync(":memory:");
    db.exec(`PRAGMA temp_store = MEMORY; PRAGMA cache_size = -4000;`);
    return new AppDatabase(db);
  }

  shrinkMemory(): void {
    try {
      this.db.exec("PRAGMA shrink_memory;");
    } catch {
      // Non-fatal on restricted builds
    }
  }

  close(): void {
    this.stmtCache.clear();
    try {
      this.db.exec("PRAGMA optimize; PRAGMA wal_checkpoint(TRUNCATE);");
    } catch {
      // In-memory DB has no WAL
    }
    this.db.close();
  }

  private prepare(sql: string): StatementSync {
    let stmt = this.stmtCache.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this.stmtCache.set(sql, stmt);
    }
    return stmt;
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private initSchema(): void {
    this.db.exec(`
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

      CREATE INDEX IF NOT EXISTS idx_install_records_backend
        ON install_records (backend_id);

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

      CREATE INDEX IF NOT EXISTS idx_task_history_created_at
        ON task_history (created_at DESC);

      CREATE TABLE IF NOT EXISTS search_history (
        query TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  // --- Settings ---
  private setSetting(key: string, value: unknown): void {
    this.prepare(
      `INSERT INTO app_settings (key, value_json) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json`,
    ).run(key, JSON.stringify(value));
  }

  loadConfig(defaultSources: () => SourceConfig[]): AppConfig {
    this.seedSourcesIfEmpty(defaultSources());
    const rows = this.prepare(
      "SELECT key, value_json FROM app_settings",
    ).all() as Array<{ key: string; value_json: string }>;
    const map = new Map<string, unknown>();
    for (const row of rows) {
      map.set(row.key, JSON.parse(row.value_json));
    }

    const rawBackend = map.get("active_backend");
    const activeBackend: BackendId =
      typeof rawBackend === "string" &&
      (BACKEND_IDS as readonly string[]).includes(rawBackend)
        ? (rawBackend as BackendId)
        : defaultBackendForPlatform();

    const rawLang = map.get("language");
    const language: Language =
      typeof rawLang === "string" &&
      (LANGUAGES as readonly string[]).includes(rawLang)
        ? (rawLang as Language)
        : "zh-cn";

    const readStr = (key: string, fallback: string | null): string | null => {
      const val = map.get(key);
      return typeof val === "string" ? val : fallback;
    };

    const rawDark = map.get("dark_theme");

    return {
      active_backend: activeBackend,
      steam_path_override: readStr("steam_path_override", null),
      greenluma_dir: readStr("greenluma_dir", null),
      export_dir: readStr("export_dir", defaultExportDir()),
      proxy_url: readStr("proxy_url", null),
      github_mirror: readStr("github_mirror", null),
      github_token: readStr("github_token", null),
      language,
      dark_theme: typeof rawDark === "boolean" ? rawDark : true,
      sources: this.listSources(),
    };
  }

  saveSettingsPatch(patch: SettingsPatch): void {
    this.transaction(() => {
      this.setSetting(
        "steam_path_override",
        nonEmptyOrNull(patch.steam_path_override),
      );
      this.setSetting("greenluma_dir", nonEmptyOrNull(patch.greenluma_dir));
      this.setSetting("export_dir", nonEmptyOrNull(patch.export_dir));
      this.setSetting("proxy_url", nonEmptyOrNull(patch.proxy_url));
      this.setSetting("github_mirror", nonEmptyOrNull(patch.github_mirror));
      this.setSetting("github_token", nonEmptyOrNull(patch.github_token));
      this.setSetting("dark_theme", patch.dark_theme);
      this.setSetting("language", patch.language);
    });
  }

  setActiveBackend(id: BackendId): void {
    this.setSetting("active_backend", id);
  }

  // --- Sources ---
  listSources(): SourceConfig[] {
    const rows = this.prepare(
      `SELECT id, name, kind, enabled, priority, repo_or_url, api_key, branch_template, is_builtin
       FROM sources ORDER BY priority ASC, id ASC`,
    ).all() as unknown as RawSourceRow[];
    return rows.map(mapSourceRow);
  }

  seedSourcesIfEmpty(defaults: SourceConfig[]): void {
    const countRow = this.prepare(
      "SELECT COUNT(*) AS cnt FROM sources",
    ).get() as { cnt: number };
    if (countRow.cnt > 0 || defaults.length === 0) return;
    this.transaction(() => {
      for (const src of defaults) {
        this.upsertSourceRaw(src, true);
      }
    });
  }

  private upsertSourceRaw(src: SourceConfig, isBuiltin: boolean): void {
    this.prepare(
      `INSERT INTO sources (id, name, kind, enabled, priority, repo_or_url, api_key, branch_template, is_builtin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         name = excluded.name,
         kind = excluded.kind,
         enabled = excluded.enabled,
         priority = excluded.priority,
         repo_or_url = excluded.repo_or_url,
         api_key = excluded.api_key,
         branch_template = excluded.branch_template,
         is_builtin = excluded.is_builtin`,
    ).run(
      src.id,
      src.name,
      src.kind,
      src.enabled ? 1 : 0,
      src.priority,
      src.repo_or_url,
      src.api_key,
      src.branch_template,
      isBuiltin ? 1 : 0,
    );
  }

  upsertSource(src: SourceConfig, isBuiltin = false): SourceConfig[] {
    this.upsertSourceRaw(src, isBuiltin);
    return this.listSources();
  }

  removeSource(id: string): SourceConfig[] {
    this.transaction(() => {
      this.prepare("DELETE FROM sources WHERE id = ?").run(id);
      this.prepare("DELETE FROM source_health WHERE source_id = ?").run(id);
      this.prepare("DELETE FROM depot_keys WHERE source_id = ?").run(id);
      this.prepare("DELETE FROM depot_key_meta WHERE source_id = ?").run(id);
    });
    return this.listSources();
  }

  toggleSource(id: string, enabled: boolean): SourceConfig[] {
    this.prepare("UPDATE sources SET enabled = ? WHERE id = ?").run(
      enabled ? 1 : 0,
      id,
    );
    return this.listSources();
  }

  reorderSources(orderedIds: string[]): SourceConfig[] {
    const current = this.listSources();
    const rank = new Map<string, number>();
    orderedIds.forEach((id, idx) => {
      rank.set(id, idx);
    });
    const sorted = [...current].sort((a, b) => {
      const ra = rank.get(a.id) ?? Number.MAX_SAFE_INTEGER;
      const rb = rank.get(b.id) ?? Number.MAX_SAFE_INTEGER;
      return ra !== rb ? ra - rb : a.priority - b.priority;
    });
    this.transaction(() => {
      const stmt = this.prepare("UPDATE sources SET priority = ? WHERE id = ?");
      sorted.forEach((s, idx) => {
        stmt.run((idx + 1) * 10, s.id);
      });
    });
    return this.listSources();
  }

  moveSource(id: string, delta: number): SourceConfig[] {
    const current = this.listSources();
    const idx = current.findIndex((s) => s.id === id);
    if (idx === -1) return current;
    const target = Math.max(0, Math.min(current.length - 1, idx + delta));
    if (target === idx) return current;
    const next = [...current];
    const [item] = next.splice(idx, 1);
    next.splice(target, 0, item);
    return this.reorderSources(next.map((s) => s.id));
  }

  resetBuiltinSources(defaults: SourceConfig[]): SourceConfig[] {
    this.transaction(() => {
      this.prepare("DELETE FROM sources").run();
      this.prepare("DELETE FROM source_health").run();
      for (const src of defaults) {
        this.upsertSourceRaw(src, true);
      }
    });
    return this.listSources();
  }

  // --- Source Health & Circuit Breaker ---
  recordSourceOutcome(
    sourceId: string,
    ok: boolean,
    latencyMs: number,
    nowMs = Date.now(),
  ): SourceHealth {
    const existing = this.prepare(
      `SELECT source_id, ewma_ms, success_count, fail_count, consecutive_fails, circuit_open_until, last_checked_at
       FROM source_health WHERE source_id = ?`,
    ).get(sourceId) as unknown as SourceHealth | undefined;

    const clampedMs = Math.max(0, Math.round(latencyMs));
    const ewmaMs = existing
      ? existing.ewma_ms > 0
        ? Math.round(
            EWMA_ALPHA * clampedMs + (1 - EWMA_ALPHA) * existing.ewma_ms,
          )
        : clampedMs
      : clampedMs;

    const successCount = (existing?.success_count ?? 0) + (ok ? 1 : 0);
    const failCount = (existing?.fail_count ?? 0) + (ok ? 0 : 1);
    const consecutiveFails = ok ? 0 : (existing?.consecutive_fails ?? 0) + 1;
    const circuitOpenUntil =
      ok || consecutiveFails < CIRCUIT_THRESHOLD
        ? 0
        : nowMs +
          CIRCUIT_BASE_MS *
            Math.min(
              CIRCUIT_MAX_MULT,
              2 ** (consecutiveFails - CIRCUIT_THRESHOLD),
            );

    const next: SourceHealth = {
      source_id: sourceId,
      ewma_ms: ewmaMs,
      success_count: successCount,
      fail_count: failCount,
      consecutive_fails: consecutiveFails,
      circuit_open_until: circuitOpenUntil,
      last_checked_at: nowMs,
    };

    this.prepare(
      `INSERT INTO source_health (source_id, ewma_ms, success_count, fail_count, consecutive_fails, circuit_open_until, last_checked_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(source_id) DO UPDATE SET
         ewma_ms = excluded.ewma_ms,
         success_count = excluded.success_count,
         fail_count = excluded.fail_count,
         consecutive_fails = excluded.consecutive_fails,
         circuit_open_until = excluded.circuit_open_until,
         last_checked_at = excluded.last_checked_at`,
    ).run(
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
    return this.prepare(
      `SELECT source_id, ewma_ms, success_count, fail_count, consecutive_fails, circuit_open_until, last_checked_at
       FROM source_health`,
    ).all() as unknown as SourceHealth[];
  }

  // --- SQLite-Indexed DepotKeys (0 MB V8 Heap Footprint) ---
  getDepotKeyMeta(sourceId: string): DepotKeyMeta | null {
    const row = this.prepare(
      `SELECT source_id, etag, last_modified, key_count, updated_at
       FROM depot_key_meta WHERE source_id = ?`,
    ).get(sourceId) as unknown as DepotKeyMeta | undefined;
    return row ?? null;
  }

  touchDepotKeyMeta(sourceId: string, updatedAt = Date.now()): void {
    this.prepare(
      "UPDATE depot_key_meta SET updated_at = ? WHERE source_id = ?",
    ).run(updatedAt, sourceId);
  }

  replaceDepotKeys(
    sourceId: string,
    entries: Iterable<[number, string]>,
    meta: {
      etag: string | null;
      lastModified: string | null;
      updatedAt: number;
    },
  ): number {
    return this.transaction(() => {
      this.prepare("DELETE FROM depot_keys WHERE source_id = ?").run(sourceId);
      const insert = this.prepare(
        "INSERT OR REPLACE INTO depot_keys (source_id, depot_id, decryption_key) VALUES (?, ?, ?)",
      );
      let count = 0;
      for (const [depotId, key] of entries) {
        insert.run(sourceId, depotId, key);
        count += 1;
      }
      this.prepare(
        `INSERT INTO depot_key_meta (source_id, etag, last_modified, key_count, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(source_id) DO UPDATE SET
           etag = excluded.etag,
           last_modified = excluded.last_modified,
           key_count = excluded.key_count,
           updated_at = excluded.updated_at`,
      ).run(sourceId, meta.etag, meta.lastModified, count, meta.updatedAt);
      return count;
    });
  }

  /**
   * Streams batched depot keys into a temp staging table so V8 heap stays
   * bounded (<2 MB) and swaps into `depot_keys` inside one atomic transaction.
   */
  async replaceDepotKeysAsync(
    sourceId: string,
    chunks: AsyncIterable<Array<[number, string]>>,
    meta: {
      etag: string | null;
      lastModified: string | null;
      updatedAt: number;
    },
  ): Promise<number> {
    this.db.exec(`
      CREATE TEMP TABLE IF NOT EXISTS _staging_depot_keys (
        depot_id INTEGER PRIMARY KEY,
        decryption_key TEXT NOT NULL
      ) WITHOUT ROWID;
      DELETE FROM _staging_depot_keys;
    `);
    try {
      const insertStaging = this.prepare(
        "INSERT OR REPLACE INTO _staging_depot_keys (depot_id, decryption_key) VALUES (?, ?)",
      );
      let count = 0;
      for await (const batch of chunks) {
        if (batch.length === 0) continue;
        this.transaction(() => {
          for (let i = 0; i < batch.length; i++) {
            const [depotId, key] = batch[i];
            insertStaging.run(depotId, key);
            count += 1;
          }
        });
      }
      this.transaction(() => {
        this.prepare("DELETE FROM depot_keys WHERE source_id = ?").run(
          sourceId,
        );
        this.prepare(
          `INSERT OR REPLACE INTO depot_keys (source_id, depot_id, decryption_key)
           SELECT ?, depot_id, decryption_key FROM _staging_depot_keys`,
        ).run(sourceId);
        this.prepare(
          `INSERT INTO depot_key_meta (source_id, etag, last_modified, key_count, updated_at)
           VALUES (?, ?, ?, ?, ?)
           ON CONFLICT(source_id) DO UPDATE SET
             etag = excluded.etag,
             last_modified = excluded.last_modified,
             key_count = excluded.key_count,
             updated_at = excluded.updated_at`,
        ).run(sourceId, meta.etag, meta.lastModified, count, meta.updatedAt);
      });
      return count;
    } finally {
      try {
        this.db.exec("DELETE FROM _staging_depot_keys;");
      } catch {
        // Non-fatal cleanup
      }
    }
  }

  getDepotKeysBatch(sourceId: string, depotIds: number[]): Map<number, string> {
    const map = new Map<number, string>();
    if (depotIds.length === 0) return map;
    if (depotIds.length <= 24) {
      const single = this.prepare(
        "SELECT decryption_key FROM depot_keys WHERE source_id = ? AND depot_id = ?",
      );
      for (let i = 0; i < depotIds.length; i++) {
        const depotId = depotIds[i];
        const row = single.get(sourceId, depotId) as
          | { decryption_key: string }
          | undefined;
        if (row) map.set(depotId, row.decryption_key);
      }
      return map;
    }
    const stmt = this.prepare(
      `SELECT depot_id, decryption_key FROM depot_keys
       WHERE source_id = ? AND depot_id IN (SELECT value FROM json_each(?))`,
    );
    for (let i = 0; i < depotIds.length; i += BATCH_QUERY_CHUNK) {
      const chunk =
        depotIds.length <= BATCH_QUERY_CHUNK
          ? depotIds
          : depotIds.slice(i, i + BATCH_QUERY_CHUNK);
      const rows = stmt.all(sourceId, JSON.stringify(chunk)) as Array<{
        depot_id: number;
        decryption_key: string;
      }>;
      for (const row of rows) {
        map.set(row.depot_id, row.decryption_key);
      }
    }
    return map;
  }

  // --- Game Metadata ---
  upsertMetadata(meta: CachedGameMetadata): void {
    this.prepare(
      `INSERT INTO game_metadata (
        app_id, name, header_url, short_description, release_date, dlcs_json, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(app_id) DO UPDATE SET
        name = excluded.name,
        header_url = excluded.header_url,
        short_description = excluded.short_description,
        release_date = excluded.release_date,
        dlcs_json = excluded.dlcs_json,
        updated_at = excluded.updated_at`,
    ).run(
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
    const row = this.prepare(
      `SELECT app_id, name, header_url, short_description, release_date, dlcs_json, updated_at
       FROM game_metadata WHERE app_id = ?`,
    ).get(appId) as unknown as RawMetadataRow | undefined;
    return row ? mapMetadataRow(row) : null;
  }

  getMetadataBatch(appIds: number[]): Map<number, CachedGameMetadata> {
    const map = new Map<number, CachedGameMetadata>();
    if (appIds.length === 0) return map;
    const stmt = this.prepare(
      `SELECT app_id, name, header_url, short_description, release_date, dlcs_json, updated_at
       FROM game_metadata WHERE app_id IN (SELECT value FROM json_each(?))`,
    );
    for (let i = 0; i < appIds.length; i += BATCH_QUERY_CHUNK) {
      const chunk =
        appIds.length <= BATCH_QUERY_CHUNK
          ? appIds
          : appIds.slice(i, i + BATCH_QUERY_CHUNK);
      const rows = stmt.all(
        JSON.stringify(chunk),
      ) as unknown as RawMetadataRow[];
      for (const row of rows) {
        const meta = mapMetadataRow(row);
        map.set(meta.app_id, meta);
      }
    }
    return map;
  }

  // --- Install Records ---
  upsertInstallRecord(rec: InstallRecord): void {
    this.prepare(
      `INSERT INTO install_records (app_id, backend_id, source_id, manifest_summary_json, installed_at)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(app_id, backend_id) DO UPDATE SET
         source_id = excluded.source_id,
         manifest_summary_json = excluded.manifest_summary_json,
         installed_at = excluded.installed_at`,
    ).run(
      rec.app_id,
      rec.backend_id,
      rec.source_id,
      rec.manifest_summary_json,
      rec.installed_at,
    );
  }

  getInstallSourcesForBackend(backendId: string): Map<number, string> {
    const rows = this.prepare(
      "SELECT app_id, source_id FROM install_records WHERE backend_id = ?",
    ).all(backendId) as Array<{ app_id: number; source_id: string }>;
    const map = new Map<number, string>();
    for (const row of rows) map.set(row.app_id, row.source_id);
    return map;
  }

  getInstallRecordsForBackend(backendId: string): Map<number, InstallRecord> {
    const rows = this.prepare(
      `SELECT app_id, backend_id, source_id, manifest_summary_json, installed_at
       FROM install_records WHERE backend_id = ?`,
    ).all(backendId) as unknown as InstallRecord[];
    const map = new Map<number, InstallRecord>();
    for (const row of rows) map.set(row.app_id, row);
    return map;
  }

  deleteInstallRecord(appId: number, backendId: string): void {
    this.prepare(
      "DELETE FROM install_records WHERE app_id = ? AND backend_id = ?",
    ).run(appId, backendId);
  }

  // --- Task History ---
  upsertTaskHistory(rec: TaskHistoryRecord): void {
    this.prepare(
      `INSERT INTO task_history (id, app_id, game_name, action, stage, status, message, created_at, finished_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         stage = excluded.stage,
         status = excluded.status,
         message = excluded.message,
         finished_at = excluded.finished_at`,
    ).run(
      rec.id,
      rec.app_id,
      rec.game_name,
      rec.action,
      rec.stage,
      rec.status,
      rec.message,
      rec.created_at,
      rec.finished_at,
    );
  }

  pruneTaskHistory(keep: number): void {
    this.prepare(
      `DELETE FROM task_history WHERE id NOT IN (
         SELECT id FROM task_history ORDER BY created_at DESC LIMIT ?
       )`,
    ).run(Math.max(1, keep));
  }

  listTaskHistory(limit: number): TaskHistoryRecord[] {
    return this.prepare(
      `SELECT id, app_id, game_name, action, stage, status, message, created_at, finished_at
       FROM task_history ORDER BY created_at DESC LIMIT ?`,
    ).all(Math.min(limit, MAX_TASK_HISTORY)) as unknown as TaskHistoryRecord[];
  }

  // --- Search History ---
  recordSearchHistory(query: string): void {
    const trimmed = query.trim();
    if (!trimmed) return;
    this.transaction(() => {
      this.prepare(
        `INSERT INTO search_history (query, updated_at) VALUES (?, ?)
         ON CONFLICT(query) DO UPDATE SET updated_at = excluded.updated_at`,
      ).run(trimmed, AppDatabase.nowTs());
      this.prepare(
        `DELETE FROM search_history WHERE query NOT IN (
           SELECT query FROM search_history ORDER BY updated_at DESC LIMIT 20
         )`,
      ).run();
    });
  }

  listSearchHistory(limit: number): string[] {
    const rows = this.prepare(
      "SELECT query FROM search_history ORDER BY updated_at DESC LIMIT ?",
    ).all(limit) as Array<{ query: string }>;
    return rows.map((r) => r.query);
  }

  clearSearchHistory(): void {
    this.db.exec("DELETE FROM search_history");
  }

  static nowTs(): number {
    return Math.floor(Date.now() / 1000);
  }
}
