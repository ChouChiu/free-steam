import crypto from "node:crypto";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  batchInstallParamsSchema,
  installGameParamsSchema,
  taskIdSchema,
} from "@shared/ipc/schemas.ts";
import { AppDatabase } from "@shared/main/db.ts";
import { AppError, formatError } from "@shared/main/error.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import type {
  AppConfig,
  InstallReport,
  SteamEnvironment,
  TaskItem,
  TaskStage,
  TaskStatus,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";
import type { LimitFunction } from "p-limit";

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
const PROGRESS_THROTTLE_MS = 80;

export class TaskStore {
  private readonly tasks = new Map<string, TaskItem>();

  constructor(db: AppDatabase) {
    try {
      db.pruneTaskHistory(100);
      for (const record of db.listTaskHistory(30).reverse()) {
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

export async function installBundleToActiveBackend(
  bundle: ManifestBundle,
  overrideDlcIds: number[] | null,
  installToBackend: InstallToBackendFn,
  env: SteamEnvironment,
  config: AppConfig,
  db: AppDatabase,
): Promise<InstallReport> {
  const payload =
    overrideDlcIds !== null ? { ...bundle, dlc_ids: overrideDlcIds } : bundle;
  const report = await installToBackend(env, config, payload);
  try {
    db.upsertInstallRecord({
      app_id: report.app_id,
      backend_id: config.active_backend,
      source_id: bundle.source_id,
      manifest_summary_json: JSON.stringify(
        bundle.depots
          .filter((depot) => depot.manifest_id)
          .map((depot) => [depot.depot_id, depot.manifest_id]),
      ),
      installed_at: AppDatabase.nowTs(),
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

function createQueuedTask(
  appId: number,
  gameName: string,
  action: string,
  preferredSourceId: string | null,
  dlcIds: number[],
): TaskItem {
  return {
    id: crypto.randomUUID(),
    app_id: appId,
    game_name: gameName,
    action,
    stage: "queued",
    progress: 0.05,
    status: "pending",
    message: "",
    preferred_source_id: preferredSourceId,
    dlc_ids: [...dlcIds],
    source_used: null,
    depot_count: null,
    backend_id: null,
    created_at: AppDatabase.nowTs(),
    finished_at: null,
  };
}

const normalizePreferredSource = (sourceId: string | null | undefined) =>
  !sourceId || sourceId === "auto" ? null : sourceId;

export interface TasksIpcDeps {
  taskStore: TaskStore;
  installLimit: LimitFunction;
  db: AppDatabase;
  configRef: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  fetchBundle: (
    config: AppConfig,
    appId: number,
    preferredSourceId: string | null,
    onProgress: (message: string) => void,
  ) => Promise<ManifestBundle>;
  installToBackend: InstallToBackendFn;
  emitTaskUpdated: (task: TaskItem) => void;
  emitTasksCleared: (remaining: TaskItem[]) => void;
  emitLibraryUpdated: () => void;
}

export function registerTasksIpc(deps: TasksIpcDeps): void {
  const emitTask = (task: TaskItem) => {
    const snapshot = { ...deps.taskStore.upsert(task) };
    deps.emitTaskUpdated(snapshot);
    return snapshot;
  };

  const persistTask = (task: TaskItem) => {
    try {
      deps.db.upsertTaskHistory(task);
    } catch (error) {
      console.warn(`[installer] Failed to persist task ${task.id}:`, error);
    }
  };

  const enqueueTask = (task: TaskItem): TaskItem => {
    const initialSnapshot = emitTask(task);
    void deps.installLimit(async () => {
      const config = deps.configRef() as AppConfig;
      let lastEmitAt = Date.now() - PROGRESS_THROTTLE_MS;
      let lastEmittedStage = task.stage;

      const publishProgress = (current: TaskItem) => {
        const now = Date.now();
        const isStateTransition =
          current.stage !== lastEmittedStage ||
          current.status === "succeeded" ||
          current.status === "failed";
        if (isStateTransition || now - lastEmitAt >= PROGRESS_THROTTLE_MS) {
          lastEmittedStage = current.stage;
          lastEmitAt = now;
          emitTask(current);
        } else {
          deps.taskStore.upsert(current);
        }
      };

      try {
        Object.assign(task, {
          status: "running",
          stage: "fetching_manifest",
          progress: 0.25,
          backend_id: config.active_backend,
        });
        publishProgress(task);

        const bundle = await deps.fetchBundle(
          config,
          task.app_id,
          task.preferred_source_id,
          (progressMessage) => {
            task.message = progressMessage;
            publishProgress(task);
          },
        );

        Object.assign(task, {
          stage: "writing_backend",
          progress: 0.75,
          source_used: bundle.source_id,
          depot_count: bundle.depots.length,
          message: `${bundle.source_id} · ${bundle.depots.length} depots`,
        });
        publishProgress(task);

        const report = await installBundleToActiveBackend(
          bundle,
          task.dlc_ids.length ? task.dlc_ids : null,
          deps.installToBackend,
          deps.steamEnv(),
          config,
          deps.db,
        );

        Object.assign(task, {
          status: "succeeded",
          stage: "completed",
          progress: 1,
          finished_at: AppDatabase.nowTs(),
          message: `[${report.app_id}] ${report.message} (${report.files_written} files)`,
        });
        persistTask(task);
        publishProgress(task);
        deps.emitLibraryUpdated();
      } catch (error) {
        Object.assign(task, {
          status: "failed",
          stage: "failed",
          finished_at: AppDatabase.nowTs(),
          message: formatError(error),
        });
        persistTask(task);
        publishProgress(task);
      }
    });
    return initialSnapshot;
  };

  const retryTask = (rawTaskId: unknown, useAutoFallback: boolean) => {
    const previous = deps.taskStore.find(taskIdSchema.parse(rawTaskId));
    if (!previous) throw AppError.notFound("Task not found");
    return enqueueTask(
      createQueuedTask(
        previous.app_id,
        previous.game_name,
        previous.action,
        useAutoFallback ? null : previous.preferred_source_id,
        previous.dlc_ids,
      ),
    );
  };

  const channels = IPC_CHANNELS.tasks;
  ipcMain.handle(channels.list, () => deps.taskStore.list());
  ipcMain.handle(channels.installGame, (_event, rawParams: unknown) => {
    const params = installGameParamsSchema.parse(rawParams);
    return enqueueTask(
      createQueuedTask(
        params.appId,
        params.gameName,
        params.action ?? "install",
        normalizePreferredSource(params.preferredSourceId),
        params.dlcIds ?? [],
      ),
    );
  });
  ipcMain.handle(channels.batchInstallGames, (_event, rawParams: unknown) => {
    const params = batchInstallParamsSchema.parse(rawParams);
    const action = params.action ?? "update";
    return params.items.map((item) =>
      enqueueTask(
        createQueuedTask(
          item.app_id,
          item.game_name,
          action,
          normalizePreferredSource(item.preferred_source_id),
          item.dlc_ids ?? [],
        ),
      ),
    );
  });
  ipcMain.handle(channels.retry, (_event, rawTaskId: unknown) =>
    retryTask(rawTaskId, false),
  );
  ipcMain.handle(channels.retryFallback, (_event, rawTaskId: unknown) =>
    retryTask(rawTaskId, true),
  );
  ipcMain.handle(channels.clearFinished, () => {
    const remaining = deps.taskStore.clearFinished();
    deps.emitTasksCleared(remaining);
    return remaining;
  });
}
