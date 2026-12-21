import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { appIdSchema, dlcIdsSchema } from "@shared/ipc/schemas.ts";
import type { AppDatabase } from "@shared/main/db.ts";
import type { AppConfig, SteamEnvironment } from "@shared/types/index.ts";
import { ipcMain } from "electron";
import { type InstalledGameSummary, scanLibrary } from "./service.ts";

export interface LibraryIpcContext {
  db: AppDatabase;
  configRef: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  listInstalled: (
    env: SteamEnvironment,
    cfg: AppConfig,
  ) => Promise<InstalledGameSummary[]>;
  updateDlcs: (
    env: SteamEnvironment,
    cfg: AppConfig,
    appId: number,
    dlcIds: number[],
  ) => Promise<void>;
  uninstall: (
    env: SteamEnvironment,
    cfg: AppConfig,
    appId: number,
  ) => Promise<void>;
  emitLibraryUpdated: () => void;
}

export function registerLibraryIpc(ctx: LibraryIpcContext): void {
  ipcMain.handle(IPC_CHANNELS.library.scan, () => {
    return scanLibrary(
      ctx.listInstalled,
      ctx.steamEnv(),
      ctx.configRef() as AppConfig,
      ctx.db,
    );
  });

  ipcMain.handle(
    IPC_CHANNELS.library.updateDlcs,
    async (_event, rawAppId: unknown, rawDlcIds: unknown) => {
      const appId = appIdSchema.parse(rawAppId);
      const dlcIds = dlcIdsSchema.parse(rawDlcIds);
      await ctx.updateDlcs(
        ctx.steamEnv(),
        ctx.configRef() as AppConfig,
        appId,
        dlcIds,
      );
      ctx.emitLibraryUpdated();
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.library.uninstall,
    async (_event, rawAppId: unknown) => {
      const appId = appIdSchema.parse(rawAppId);
      const cfg = ctx.configRef() as AppConfig;
      await ctx.uninstall(ctx.steamEnv(), cfg, appId);
      try {
        ctx.db.deleteInstallRecord(appId, cfg.active_backend);
      } catch (err) {
        console.warn(
          `[library] Failed to delete install record for ${appId}:`,
          err,
        );
      }
      ctx.emitLibraryUpdated();
    },
  );
}
