import fs from "node:fs";
import path from "node:path";
import {
  DatabaseSync,
  type SQLInputValue,
  type StatementSync,
} from "node:sqlite";
import { AppError, formatError } from "./error.ts";

export const DB_SCHEMA_VERSION = 2;

export class SqliteConnection {
  private readonly db: DatabaseSync;
  private readonly statementCache = new Map<string, StatementSync>();

  private constructor(db: DatabaseSync, resetIfOutdated: boolean) {
    this.db = db;
    if (resetIfOutdated) {
      const row = db.prepare("PRAGMA user_version").get() as
        | { user_version?: number }
        | undefined;
      if ((row?.user_version ?? 0) < DB_SCHEMA_VERSION) {
        const tables = db
          .prepare(
            "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'",
          )
          .all() as { name: string }[];
        for (const { name } of tables) {
          db.exec(`DROP TABLE IF EXISTS "${name.replaceAll('"', '""')}"`);
        }
        db.exec(`PRAGMA user_version = ${DB_SCHEMA_VERSION}`);
      }
    }
  }

  static open(filePath: string): SqliteConnection {
    try {
      const parentDir = path.dirname(filePath);
      if (parentDir && parentDir !== ".") {
        fs.mkdirSync(parentDir, { recursive: true });
      }
      const db = new DatabaseSync(filePath);
      db.exec(
        "PRAGMA journal_mode=WAL;PRAGMA synchronous=NORMAL;PRAGMA temp_store=MEMORY;PRAGMA cache_size=-2000;PRAGMA mmap_size=8388608;PRAGMA journal_size_limit=4194304;PRAGMA busy_timeout=5000;",
      );
      return new SqliteConnection(db, true);
    } catch (error) {
      throw AppError.database(formatError(error));
    }
  }

  static openInMemory(): SqliteConnection {
    const db = new DatabaseSync(":memory:");
    db.exec("PRAGMA temp_store=MEMORY;PRAGMA cache_size=-2000;");
    return new SqliteConnection(db, false);
  }

  static nowTs = () => Math.floor(Date.now() / 1000);

  exec(sql: string): void {
    this.db.exec(sql);
  }

  prepare(sql: string): StatementSync {
    let stmt = this.statementCache.get(sql);
    if (!stmt) {
      stmt = this.db.prepare(sql);
      this.statementCache.set(sql, stmt);
    }
    return stmt;
  }

  prepareUncached(sql: string): StatementSync {
    return this.db.prepare(sql);
  }

  run(sql: string, ...params: SQLInputValue[]): void {
    this.prepare(sql).run(...params);
  }

  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined {
    return this.prepare(sql).get(...params) as T | undefined;
  }

  all<T>(sql: string, ...params: SQLInputValue[]): T[] {
    return this.prepare(sql).all(...params) as T[];
  }

  transaction<T>(fn: () => T): T {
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

  shrinkMemory(): void {
    try {
      this.db.exec("PRAGMA wal_checkpoint(PASSIVE);PRAGMA shrink_memory;");
    } catch (error) {
      console.warn("[sqlite] shrink_memory failed:", formatError(error));
    }
  }

  close(): void {
    this.statementCache.clear();
    try {
      this.db.exec("PRAGMA optimize;PRAGMA wal_checkpoint(TRUNCATE);");
    } catch (error) {
      console.warn("[sqlite] close checkpoint failed:", formatError(error));
    }
    this.db.close();
  }
}
