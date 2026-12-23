import type { SqliteConnection } from "@shared/main/sqlite.ts";

export function ensureSourcesSchema(conn: SqliteConnection): void {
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

  const columns = new Set(
    conn
      .all<{ name: string }>("PRAGMA table_info(sources)")
      .map((column) => column.name),
  );
  if (!columns.has("headers_json")) {
    conn.exec(
      "ALTER TABLE sources ADD COLUMN headers_json TEXT NOT NULL DEFAULT '{}'",
    );
  }
  if (!columns.has("adapter")) {
    conn.exec(
      "ALTER TABLE sources ADD COLUMN adapter TEXT NOT NULL DEFAULT 'auto'",
    );
  }
  if (!columns.has("index_url")) {
    conn.exec("ALTER TABLE sources ADD COLUMN index_url TEXT");
  }
}
