import type { SqliteConnection } from "@shared/main/sqlite.ts";
import type { SourceHealth } from "@shared/types/index.ts";

const CIRCUIT_BREAKER_THRESHOLD = 3;
const CIRCUIT_BREAKER_BASE_MS = 300_000;

export class SourceHealthRepo {
  private readonly conn: SqliteConnection;

  constructor(conn: SqliteConnection) {
    this.conn = conn;
  }

  recordOutcome(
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

  list(): SourceHealth[] {
    return this.conn.all<SourceHealth>(
      "SELECT source_id, ewma_ms, success_count, fail_count, consecutive_fails, circuit_open_until, last_checked_at FROM source_health",
    );
  }
}
