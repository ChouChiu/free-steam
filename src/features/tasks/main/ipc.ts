import crypto from "node:crypto";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  batchInstallParamsSchema,
  installGameParamsSchema,
  taskIdSchema,
} from "@shared/ipc/schemas.ts";
import type { LimitFunction } from "@shared/main/concurrency.ts";
import { AppError, formatError } from "@shared/main/error.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import { SqliteConnection } from "@shared/main/sqlite.ts";
import type {
  AppConfig,
  SteamEnvironment,
  TaskItem,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";
import type { TasksRepo } from "./repo.ts";
import {
  type InstallToBackendFn,
  installBundleToActiveBackend,
  type RecordInstallFn,
  type TaskStore,
} from "./store.ts";

const PROGRESS_THROTTLE_MS = 80;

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
    created_at: SqliteConnection.nowTs(),
    finished_at: null,
  };
}

const normalizePreferredSource = (sourceId: string | null | undefined) =>
  !sourceId || sourceId === "auto" ? null : sourceId;

export interface TasksIpcDeps {
  taskStore: TaskStore;
  tasksRepo: TasksRepo;
  installLimit: LimitFunction;
  configRef: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  fetchBundle: (
    config: AppConfig,
    appId: number,
    preferredSourceId: string | null,
    onProgress: (message: string) => void,
  ) => Promise<ManifestBundle>;
  installToBackend: InstallToBackendFn;
  recordInstall: RecordInstallFn;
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
      deps.tasksRepo.upsertTaskHistory(task);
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
          deps.recordInstall,
        );

        Object.assign(task, {
          status: "succeeded",
          stage: "completed",
          progress: 1,
          finished_at: SqliteConnection.nowTs(),
          message: `[${report.app_id}] ${report.message} (${report.files_written} files)`,
        });
        persistTask(task);
        publishProgress(task);
        deps.emitLibraryUpdated();
      } catch (error) {
        Object.assign(task, {
          status: "failed",
          stage: "failed",
          finished_at: SqliteConnection.nowTs(),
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
