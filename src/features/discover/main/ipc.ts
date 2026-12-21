import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { appIdSchema, searchQuerySchema } from "@shared/ipc/schemas.ts";
import type { AppDatabase } from "@shared/main/db.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { ipcMain } from "electron";
import type { DiscoverService } from "./service.ts";

export interface DiscoverIpcContext {
  service: DiscoverService;
  db: AppDatabase;
  configRef: () => Readonly<AppConfig>;
}

export function registerDiscoverIpc(ctx: DiscoverIpcContext): void {
  ipcMain.handle(
    IPC_CHANNELS.discover.searchStore,
    (_event, rawQuery: unknown) => {
      const query = searchQuerySchema.parse(rawQuery);
      return ctx.service.search(ctx.configRef(), query);
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.discover.getGameDetail,
    (_event, rawAppId: unknown, forceRefresh = false) => {
      const appId = appIdSchema.parse(rawAppId);
      return ctx.service.detail(ctx.configRef(), appId, Boolean(forceRefresh));
    },
  );

  ipcMain.handle(IPC_CHANNELS.discover.getFeaturedFeed, () => {
    return ctx.service.featured(ctx.configRef());
  });

  ipcMain.handle(IPC_CHANNELS.discover.listSearchHistory, () => {
    return ctx.db.listSearchHistory(12);
  });

  ipcMain.handle(
    IPC_CHANNELS.discover.addSearchHistory,
    (_event, rawQuery: unknown) => {
      const query = searchQuerySchema.parse(rawQuery);
      ctx.db.recordSearchHistory(query);
      return ctx.db.listSearchHistory(12);
    },
  );

  ipcMain.handle(IPC_CHANNELS.discover.clearSearchHistory, () => {
    ctx.db.clearSearchHistory();
    return [];
  });
}
