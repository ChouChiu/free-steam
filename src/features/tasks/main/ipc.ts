import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  batchInstallParamsSchema,
  installGameParamsSchema,
  taskIdSchema,
} from "@shared/ipc/schemas.ts";
import { ipcMain } from "electron";
import { createTaskService, type TaskServiceDeps } from "./service.ts";

export function registerTasksIpc(deps: TaskServiceDeps): void {
  const service = createTaskService(deps);
  const channels = IPC_CHANNELS.tasks;
  ipcMain.handle(channels.list, () => service.list());
  ipcMain.handle(channels.installGame, (_event, rawParams: unknown) => {
    const params = installGameParamsSchema.parse(rawParams);
    return service.enqueue(
      params.appId,
      params.gameName,
      params.action ?? "install",
      params.preferredSourceId,
      params.dlcIds ?? [],
    );
  });
  ipcMain.handle(channels.batchInstallGames, (_event, rawParams: unknown) => {
    const params = batchInstallParamsSchema.parse(rawParams);
    const action = params.action ?? "update";
    return params.items.map((item) =>
      service.enqueue(
        item.app_id,
        item.game_name,
        action,
        item.preferred_source_id,
        item.dlc_ids ?? [],
      ),
    );
  });
  ipcMain.handle(channels.retry, (_event, rawTaskId: unknown) =>
    service.retry(taskIdSchema.parse(rawTaskId), false),
  );
  ipcMain.handle(channels.retryFallback, (_event, rawTaskId: unknown) =>
    service.retry(taskIdSchema.parse(rawTaskId), true),
  );
  ipcMain.handle(channels.clearFinished, () => service.clearFinished());
}
