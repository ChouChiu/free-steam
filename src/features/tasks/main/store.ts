import type { TaskItem, TaskStage, TaskStatus } from "@shared/types/index.ts";
import type { TasksRepo } from "./repo.ts";

const VALID_TASK_STATUSES = new Set<string>([
  "pending",
  "running",
  "succeeded",
  "failed",
]);
const VALID_TASK_STAGES = new Set<string>([
  "queued",
  "fetching_manifest",
  "writing_backend",
  "completed",
  "failed",
]);

export class TaskStore {
  private readonly tasks = new Map<string, TaskItem>();

  constructor(repo: Pick<TasksRepo, "pruneTaskHistory" | "listTaskHistory">) {
    try {
      repo.pruneTaskHistory(100);
      for (const record of repo.listTaskHistory(30).reverse()) {
        const status = (
          VALID_TASK_STATUSES.has(record.status) ? record.status : "succeeded"
        ) as TaskStatus;
        const stage = (
          VALID_TASK_STAGES.has(record.stage)
            ? record.stage
            : status === "failed"
              ? "failed"
              : status === "pending"
                ? "queued"
                : "completed"
        ) as TaskStage;
        this.tasks.set(record.id, {
          ...record,
          stage,
          status,
          progress:
            status === "succeeded" || status === "failed"
              ? 1
              : status === "running"
                ? 0.5
                : 0.05,
          preferred_source_id: null,
          dlc_ids: [],
          source_used: null,
          depot_count: null,
          backend_id: null,
        });
      }
    } catch (error) {
      console.warn("[taskStore] Failed to hydrate task history:", error);
    }
  }

  upsert(task: TaskItem): TaskItem {
    const existing = this.tasks.get(task.id);
    if (existing) return Object.assign(existing, task);
    const copy = { ...task };
    this.tasks.set(copy.id, copy);
    if (this.tasks.size > 100) {
      const oldestKey = this.tasks.keys().next().value;
      if (oldestKey !== undefined) this.tasks.delete(oldestKey);
    }
    return copy;
  }

  find(taskId: string): TaskItem | null {
    const found = this.tasks.get(taskId);
    return found ? { ...found } : null;
  }

  list(): TaskItem[] {
    return Array.from(this.tasks.values(), (task) => ({ ...task })).reverse();
  }

  clearFinished(): TaskItem[] {
    for (const [id, task] of this.tasks) {
      if (task.status !== "pending" && task.status !== "running") {
        this.tasks.delete(id);
      }
    }
    return this.list();
  }
}
