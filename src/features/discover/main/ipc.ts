import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { appIdSchema, searchQuerySchema } from "@shared/ipc/schemas.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { ipcMain } from "electron";
import type { DiscoverRepo } from "./repo.ts";
import type { DiscoverService } from "./service.ts";

export interface DiscoverIpcDeps {
  discoverService: DiscoverService;
  discoverRepo: DiscoverRepo;
  configRef: () => Readonly<AppConfig>;
}

export function registerDiscoverIpc(deps: DiscoverIpcDeps): void {
  const channels = IPC_CHANNELS.discover;
  ipcMain.handle(channels.searchStore, (_event, rawQuery: unknown) =>
    deps.discoverService.search(
      deps.configRef(),
      searchQuerySchema.parse(rawQuery),
    ),
  );
  ipcMain.handle(
    channels.getGameDetail,
    (_event, rawAppId: unknown, forceRefresh = false) =>
      deps.discoverService.detail(
        deps.configRef(),
        appIdSchema.parse(rawAppId),
        Boolean(forceRefresh),
      ),
  );
  ipcMain.handle(channels.getFeaturedFeed, () =>
    deps.discoverService.featured(deps.configRef()),
  );
  ipcMain.handle(channels.listSearchHistory, () =>
    deps.discoverRepo.listSearchHistory(12),
  );
  ipcMain.handle(channels.addSearchHistory, (_event, rawQuery: unknown) => {
    deps.discoverRepo.recordSearchHistory(searchQuerySchema.parse(rawQuery));
    return deps.discoverRepo.listSearchHistory(12);
  });
  ipcMain.handle(channels.clearSearchHistory, () => {
    deps.discoverRepo.clearSearchHistory();
    return [];
  });
}
