import type { AppDatabase } from "@shared/main/db.ts";
import type { TaskItem, TaskStage, TaskStatus } from "@shared/types/index.ts";

export const MAX_IN_MEMORY_TASKS = 100;

function isTaskStatus(s: string): s is TaskStatus {
  return (
    s === "pending" || s === "running" || s === "succeeded" || s === "failed"
  );
}

function isTaskStage(s: string): s is TaskStage {
  return (
    s === "queued" ||
    s === "fetching_manifest" ||
    s === "writing_backend" ||
    s === "completed" ||
    s === "failed"
  );
}

/**
 * O(1) Map-backed TaskStore preserving newest-first insertion order without
 * linear array scans or double cloning on hot progress ticks.
 */
export class TaskStore {
  private readonly map = new Map<string, TaskItem>();

  constructor(db: AppDatabase) {
    try {
      db.pruneTaskHistory(MAX_IN_MEMORY_TASKS);
      const history = db.listTaskHistory(30);
      // Store oldest-first in Map so reverse iteration yields newest-first
      for (let i = history.length - 1; i >= 0; i--) {
        const r = history[i];
        const status: TaskStatus = isTaskStatus(r.status)
          ? r.status
          : "succeeded";
        const stage: TaskStage = isTaskStage(r.stage)
          ? r.stage
          : status === "failed"
            ? "failed"
            : status === "pending"
              ? "queued"
              : "completed";
        const progress =
          status === "succeeded" || status === "failed"
            ? 1
            : status === "running"
              ? 0.5
              : 0.05;
        this.map.set(r.id, {
          id: r.id,
          app_id: r.app_id,
          game_name: r.game_name,
          action: r.action,
          stage,
          progress,
          status,
          message: r.message,
          preferred_source_id: null,
          dlc_ids: [],
          source_used: null,
          depot_count: null,
          backend_id: null,
          created_at: r.created_at,
          finished_at: r.finished_at,
        });
      }
    } catch (err) {
      console.warn("[taskStore] Failed to hydrate task history:", err);
    }
  }

  upsert(task: TaskItem): TaskItem {
    const existing = this.map.get(task.id);
    if (existing) {
      Object.assign(existing, task);
      return existing;
    }
    const copy = { ...task };
    this.map.set(copy.id, copy);
    if (this.map.size > MAX_IN_MEMORY_TASKS) {
      const oldestKey = this.map.keys().next().value;
      if (oldestKey !== undefined) {
        this.map.delete(oldestKey);
      }
    }
    return copy;
  }

  find(taskId: string): TaskItem | null {
    const found = this.map.get(taskId);
    return found ? { ...found } : null;
  }

  list(): TaskItem[] {
    const out = new Array<TaskItem>(this.map.size);
    let idx = this.map.size - 1;
    for (const item of this.map.values()) {
      out[idx] = { ...item };
      idx -= 1;
    }
    return out;
  }

  clearFinished(): TaskItem[] {
    for (const [id, item] of this.map) {
      if (item.status !== "pending" && item.status !== "running") {
        this.map.delete(id);
      }
    }
    return this.list();
  }
}
