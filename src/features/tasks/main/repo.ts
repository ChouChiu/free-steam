import type { SqliteConnection } from "@shared/main/sqlite.ts";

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

export class TasksRepo {
  private readonly conn: SqliteConnection;

  constructor(conn: SqliteConnection) {
    this.conn = conn;
    conn.exec(`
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
    `);
  }

  upsertTaskHistory(record: TaskHistoryRecord): void {
    this.conn.run(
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
    this.conn.run(
      "DELETE FROM task_history WHERE id NOT IN (SELECT id FROM task_history ORDER BY created_at DESC LIMIT ?)",
      Math.max(1, keepCount),
    );
  }

  listTaskHistory(limit: number): TaskHistoryRecord[] {
    return this.conn.all<TaskHistoryRecord>(
      "SELECT id, app_id, game_name, action, stage, status, message, created_at, finished_at FROM task_history ORDER BY created_at DESC LIMIT ?",
      Math.min(limit, 100),
    );
  }
}
