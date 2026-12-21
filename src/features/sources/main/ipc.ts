import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  addSourceParamsSchema,
  moveSourceDeltaSchema,
  reorderSourcesSchema,
  sourceIdSchema,
  updateSourceParamsSchema,
} from "@shared/ipc/schemas.ts";
import type { AppDatabase } from "@shared/main/db.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import { ipcMain } from "electron";
import {
  addSource,
  autoSortSourcesByHealth,
  pingAllSources,
  pingOneSource,
  resetDefaultSources,
  updateSource,
} from "./service.ts";

export interface SourcesIpcContext {
  http: HttpClientPool;
  db: AppDatabase;
  configRef: () => Readonly<AppConfig>;
  reloadConfig: () => Readonly<AppConfig>;
}

export function registerSourcesIpc(ctx: SourcesIpcContext): void {
  const sync = (next: SourceConfig[]) => {
    ctx.reloadConfig();
    return next;
  };

  ipcMain.handle(IPC_CHANNELS.sources.list, () => ctx.db.listSources());

  ipcMain.handle(IPC_CHANNELS.sources.getHealth, () =>
    ctx.db.listSourceHealth(),
  );

  ipcMain.handle(IPC_CHANNELS.sources.autoSortByHealth, () =>
    sync(autoSortSourcesByHealth(ctx.db)),
  );

  ipcMain.handle(IPC_CHANNELS.sources.add, (_event, rawParams: unknown) => {
    const params = addSourceParamsSchema.parse(rawParams);
    return sync(addSource(ctx.db, params));
  });

  ipcMain.handle(IPC_CHANNELS.sources.update, (_event, rawParams: unknown) => {
    const params = updateSourceParamsSchema.parse(rawParams);
    return sync(updateSource(ctx.db, params.sourceId, params));
  });

  ipcMain.handle(
    IPC_CHANNELS.sources.remove,
    (_event, rawSourceId: unknown) => {
      const sourceId = sourceIdSchema.parse(rawSourceId);
      return sync(ctx.db.removeSource(sourceId));
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.sources.toggle,
    (_event, rawSourceId: unknown, rawEnabled: unknown) => {
      const sourceId = sourceIdSchema.parse(rawSourceId);
      return sync(ctx.db.toggleSource(sourceId, Boolean(rawEnabled)));
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.sources.move,
    (_event, rawSourceId: unknown, rawDelta: unknown) => {
      const sourceId = sourceIdSchema.parse(rawSourceId);
      const delta = moveSourceDeltaSchema.parse(rawDelta);
      return sync(ctx.db.moveSource(sourceId, delta));
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.sources.reorder,
    (_event, rawSourceIds: unknown) => {
      const sourceIds = reorderSourcesSchema.parse(rawSourceIds);
      return sync(ctx.db.reorderSources(sourceIds));
    },
  );

  ipcMain.handle(IPC_CHANNELS.sources.ping, (_event, rawSourceId: unknown) => {
    const sourceId = sourceIdSchema.parse(rawSourceId);
    return pingOneSource(ctx.http, ctx.db, ctx.configRef(), sourceId);
  });

  ipcMain.handle(IPC_CHANNELS.sources.pingAll, () =>
    pingAllSources(ctx.http, ctx.db, ctx.configRef()),
  );

  ipcMain.handle(IPC_CHANNELS.sources.resetDefaults, () =>
    sync(resetDefaultSources(ctx.db)),
  );
}
