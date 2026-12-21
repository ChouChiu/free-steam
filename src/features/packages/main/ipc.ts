import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  appIdSchema,
  appIdsSchema,
  filePathSchema,
} from "@shared/ipc/schemas.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import type {
  AppConfig,
  InstallReport,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";
import {
  batchExportGamesToDir,
  exportGameToZip,
  inspectLocalPackage,
  parseLocalPackage,
} from "./service.ts";

export interface PackagesIpcContext {
  configRef: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  installBundle: (
    bundle: ManifestBundle,
    env: SteamEnvironment,
    cfg: AppConfig,
  ) => Promise<InstallReport>;
  emitLibraryUpdated: () => void;
}

export function registerPackagesIpc(ctx: PackagesIpcContext): void {
  ipcMain.handle(
    IPC_CHANNELS.packages.inspectLocal,
    (_event, filePath: unknown) => {
      return inspectLocalPackage(filePathSchema.parse(filePath));
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.packages.importLocal,
    async (_event, filePath: unknown): Promise<InstallReport> => {
      const validPath = filePathSchema.parse(filePath);
      const bundle = await parseLocalPackage(validPath);
      const report = await ctx.installBundle(
        bundle,
        ctx.steamEnv(),
        ctx.configRef() as AppConfig,
      );
      ctx.emitLibraryUpdated();
      return report;
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.packages.exportGame,
    (_event, appId: unknown, outputPath: unknown) => {
      return exportGameToZip(
        ctx.steamEnv(),
        appIdSchema.parse(appId),
        filePathSchema.parse(outputPath),
      );
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.packages.batchExportGames,
    (_event, appIds: unknown, outputDir: unknown) => {
      return batchExportGamesToDir(
        ctx.steamEnv(),
        appIdsSchema.parse(appIds),
        filePathSchema.parse(outputDir),
      );
    },
  );
}
