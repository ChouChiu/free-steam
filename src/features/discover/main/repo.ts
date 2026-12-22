import { SqliteConnection } from "@shared/main/sqlite.ts";
import type { CachedDlc, StoreGameDetail } from "@shared/types/index.ts";

const SQL_BATCH_SIZE = 1000;

export type CachedGameMetadata = StoreGameDetail & { updated_at: number };

interface RawMetadataRow {
  app_id: number;
  name: string;
  header_url: string;
  short_description: string;
  release_date: string;
  dlcs_json: string;
  updated_at: number;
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

export class DiscoverRepo {
  private readonly conn: SqliteConnection;

  constructor(conn: SqliteConnection) {
    this.conn = conn;
    conn.exec(`
      CREATE TABLE IF NOT EXISTS game_metadata (
        app_id INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        header_url TEXT NOT NULL,
        short_description TEXT NOT NULL DEFAULT '',
        release_date TEXT NOT NULL DEFAULT '',
        dlcs_json TEXT NOT NULL DEFAULT '[]',
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS search_history (
        query TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL
      );
    `);
  }

  upsertMetadata(meta: CachedGameMetadata): void {
    this.conn.run(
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
    const row = this.conn.get<RawMetadataRow>(
      "SELECT app_id, name, header_url, short_description, release_date, dlcs_json, updated_at FROM game_metadata WHERE app_id = ?",
      appId,
    );
    return row ? mapMetadataRow(row) : null;
  }

  getMetadataBatch(appIds: number[]): Map<number, CachedGameMetadata> {
    const result = new Map<number, CachedGameMetadata>();
    for (let i = 0; i < appIds.length; i += SQL_BATCH_SIZE) {
      const slice = appIds.slice(i, i + SQL_BATCH_SIZE);
      const rows = this.conn.all<RawMetadataRow>(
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

  recordSearchHistory(rawQuery: string): void {
    const query = rawQuery.trim();
    if (!query) return;
    this.conn.transaction(() => {
      this.conn.run(
        "INSERT OR REPLACE INTO search_history (query, updated_at) VALUES (?, ?)",
        query,
        SqliteConnection.nowTs(),
      );
      this.conn.run(
        "DELETE FROM search_history WHERE query NOT IN (SELECT query FROM search_history ORDER BY updated_at DESC LIMIT 20)",
      );
    });
  }

  listSearchHistory(limit: number): string[] {
    return this.conn
      .all<{ query: string }>(
        "SELECT query FROM search_history ORDER BY updated_at DESC LIMIT ?",
        limit,
      )
      .map((row) => row.query);
  }

  clearSearchHistory(): void {
    this.conn.exec("DELETE FROM search_history");
  }
}
