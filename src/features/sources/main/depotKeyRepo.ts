import type { SQLInputValue } from "node:sqlite";
import type { SqliteConnection } from "@shared/main/sqlite.ts";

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

export class DepotKeyRepo {
  private readonly conn: SqliteConnection;

  constructor(conn: SqliteConnection) {
    this.conn = conn;
  }

  getMeta(sourceId: string): DepotKeyMeta | null {
    return (
      this.conn.get<DepotKeyMeta>(
        "SELECT source_id, etag, last_modified, key_count, updated_at FROM depot_key_meta WHERE source_id = ?",
        sourceId,
      ) ?? null
    );
  }

  touchMeta(sourceId: string, updatedAt = Date.now()): void {
    this.conn.run(
      "UPDATE depot_key_meta SET updated_at = ? WHERE source_id = ?",
      updatedAt,
      sourceId,
    );
  }

  private saveMeta(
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

  private bulkInsert(sourceId: string, rows: [number, string][]): void {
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

  replace(
    sourceId: string,
    entries: Iterable<[number, string]>,
    meta: DepotKeyMetaInput,
  ): number {
    const list = Array.isArray(entries) ? entries : [...entries];
    return this.conn.transaction(() => {
      this.conn.run("DELETE FROM depot_keys WHERE source_id = ?", sourceId);
      if (list.length) this.bulkInsert(sourceId, list);
      this.saveMeta(sourceId, list.length, meta);
      return list.length;
    });
  }

  async replaceAsync(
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
        this.saveMeta(sourceId, count, meta);
      });
      return count;
    } finally {
      this.conn.exec("DELETE FROM _staging_dk;");
    }
  }

  getBatch(sourceId: string, depotIds: number[]): Map<number, string> {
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
