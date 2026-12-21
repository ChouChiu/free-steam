import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  batchInstallParamsSchema,
  installGameParamsSchema,
  taskIdSchema,
} from "@shared/ipc/schemas.ts";
import { AppError } from "@shared/main/error.ts";
import type {
  AppConfig,
  SteamEnvironment,
  TaskItem,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";
import type { LimitFunction } from "p-limit";
import { type InstallerDeps, newTask, runInstallTask } from "./service.ts";
import type { TaskStore } from "./taskStore.ts";

const PROGRESS_THROTTLE_MS = 80;

export interface InstallerIpcContext extends InstallerDeps {
  taskStore: TaskStore;
  installLimit: LimitFunction;
  configRef: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  emitTaskUpdated: (task: TaskItem) => void;
  emitTasksCleared: (remaining: TaskItem[]) => void;
  emitLibraryUpdated: () => void;
}

function normalizePreferredSource(
  sourceId: string | null | undefined,
): string | null {
  if (!sourceId || sourceId === "auto") return null;
  return sourceId;
}

function emitTask(ctx: InstallerIpcContext, task: TaskItem): TaskItem {
  const saved = ctx.taskStore.upsert(task);
  const snapshot = { ...saved };
  ctx.emitTaskUpdated(snapshot);
  return snapshot;
}

function spawnTask(ctx: InstallerIpcContext, task: TaskItem): TaskItem {
  const returned = emitTask(ctx, task);

  void ctx.installLimit(async () => {
    try {
      const cfg = ctx.configRef() as AppConfig;
      const env = ctx.steamEnv();
      let lastEmit = Date.now() - PROGRESS_THROTTLE_MS;
      let lastStage = task.stage;

      await runInstallTask(task, ctx, env, cfg, (updated) => {
        const stageChanged = updated.stage !== lastStage;
        const terminal =
          updated.status === "succeeded" || updated.status === "failed";
        const now = Date.now();
        if (
          stageChanged ||
          terminal ||
          now - lastEmit >= PROGRESS_THROTTLE_MS
        ) {
          lastStage = updated.stage;
          lastEmit = now;
          emitTask(ctx, updated);
        } else {
          ctx.taskStore.upsert(updated);
        }
      });
      ctx.emitLibraryUpdated();
    } catch {
      // Failure state already recorded and emitted by runInstallTask
    }
  });

  return returned;
}

export function registerTasksIpc(ctx: InstallerIpcContext): void {
  ipcMain.handle(IPC_CHANNELS.tasks.list, () => {
    return ctx.taskStore.list();
  });

  ipcMain.handle(
    IPC_CHANNELS.tasks.installGame,
    (_event, rawParams: unknown) => {
      const params = installGameParamsSchema.parse(rawParams);
      const task = newTask(
        params.appId,
        params.gameName,
        params.action ?? "install",
        normalizePreferredSource(params.preferredSourceId),
        params.dlcIds ?? [],
      );
      return spawnTask(ctx, task);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.tasks.batchInstallGames,
    (_event, rawParams: unknown) => {
      const params = batchInstallParamsSchema.parse(rawParams);
      const action = params.action ?? "update";
      return params.items.map((item) => {
        const task = newTask(
          item.app_id,
          item.game_name,
          action,
          normalizePreferredSource(item.preferred_source_id),
          item.dlc_ids ?? [],
        );
        return spawnTask(ctx, task);
      });
    },
  );

  ipcMain.handle(IPC_CHANNELS.tasks.retry, (_event, rawTaskId: unknown) => {
    const taskId = taskIdSchema.parse(rawTaskId);
    const old = ctx.taskStore.find(taskId);
    if (!old) throw AppError.notFound("Task not found");
    const next = newTask(
      old.app_id,
      old.game_name,
      old.action,
      old.preferred_source_id,
      old.dlc_ids,
    );
    return spawnTask(ctx, next);
  });

  ipcMain.handle(
    IPC_CHANNELS.tasks.retryFallback,
    (_event, rawTaskId: unknown) => {
      const taskId = taskIdSchema.parse(rawTaskId);
      const old = ctx.taskStore.find(taskId);
      if (!old) throw AppError.notFound("Task not found");
      const next = newTask(
        old.app_id,
        old.game_name,
        old.action,
        null,
        old.dlc_ids,
      );
      return spawnTask(ctx, next);
    },
  );

  ipcMain.handle(IPC_CHANNELS.tasks.clearFinished, () => {
    const remaining = ctx.taskStore.clearFinished();
    ctx.emitTasksCleared(remaining);
    return remaining;
  });
}
