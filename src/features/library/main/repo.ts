import type { SqliteConnection } from "@shared/main/sqlite.ts";

export interface InstallRecord {
  app_id: number;
  backend_id: string;
  source_id: string;
  manifest_summary_json: string;
  installed_at: number;
}

export class LibraryRepo {
  private readonly conn: SqliteConnection;

  constructor(conn: SqliteConnection) {
    this.conn = conn;
    conn.exec(`
      CREATE TABLE IF NOT EXISTS install_records (
        app_id INTEGER NOT NULL,
        backend_id TEXT NOT NULL,
        source_id TEXT NOT NULL,
        manifest_summary_json TEXT NOT NULL DEFAULT '{}',
        installed_at INTEGER NOT NULL,
        PRIMARY KEY (app_id, backend_id)
      );
      CREATE INDEX IF NOT EXISTS idx_install_records_backend ON install_records(backend_id);
    `);
  }

  upsertInstallRecord(record: InstallRecord): void {
    this.conn.run(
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
      this.conn
        .all<{ app_id: number; source_id: string }>(
          "SELECT app_id, source_id FROM install_records WHERE backend_id = ?",
          backendId,
        )
        .map((row) => [row.app_id, row.source_id]),
    );
  }

  deleteInstallRecord(appId: number, backendId: string): void {
    this.conn.run(
      "DELETE FROM install_records WHERE app_id = ? AND backend_id = ?",
      appId,
      backendId,
    );
  }
}
