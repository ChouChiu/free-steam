import type { ManifestBundle } from "@shared/main/manifest.ts";
import { SqliteConnection } from "@shared/main/sqlite.ts";
import type {
  AppConfig,
  InstallReport,
  SteamEnvironment,
  TaskItem,
  TaskStage,
  TaskStatus,
} from "@shared/types/index.ts";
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

  constructor(repo: TasksRepo) {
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

export type InstallToBackendFn = (
  env: SteamEnvironment,
  config: AppConfig,
  payload: Pick<ManifestBundle, "app_id" | "depots" | "dlc_ids" | "tokens">,
) => Promise<{ app_id: number; files_written: number; message: string }>;

export type RecordInstallFn = (record: {
  app_id: number;
  backend_id: string;
  source_id: string;
  manifest_summary_json: string;
  installed_at: number;
}) => void;

export async function installBundleToActiveBackend(
  bundle: ManifestBundle,
  overrideDlcIds: number[] | null,
  installToBackend: InstallToBackendFn,
  env: SteamEnvironment,
  config: AppConfig,
  recordInstall: RecordInstallFn,
): Promise<InstallReport> {
  const payload =
    overrideDlcIds !== null ? { ...bundle, dlc_ids: overrideDlcIds } : bundle;
  const report = await installToBackend(env, config, payload);
  try {
    recordInstall({
      app_id: report.app_id,
      backend_id: config.active_backend,
      source_id: bundle.source_id,
      manifest_summary_json: JSON.stringify(
        bundle.depots
          .filter((depot) => depot.manifest_id)
          .map((depot) => [depot.depot_id, depot.manifest_id]),
      ),
      installed_at: SqliteConnection.nowTs(),
    });
  } catch (error) {
    console.warn(
      `[installer] Failed to record install for ${report.app_id}:`,
      error,
    );
  }
  return {
    app_id: report.app_id,
    backend_id: config.active_backend,
    files_written: report.files_written,
    message: report.message,
  };
}
