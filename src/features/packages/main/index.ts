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
  batchExportGameZips,
  exportGameZip,
  inspectLocalPackage,
  parseLocalPackage,
} from "./packageFiles.ts";

export interface PackagesIpcDeps {
  configRef: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  installBundle: (
    bundle: ManifestBundle,
    env: SteamEnvironment,
    config: AppConfig,
  ) => Promise<InstallReport>;
  emitLibraryUpdated: () => void;
}

export function registerPackagesIpc(deps: PackagesIpcDeps): void {
  const channels = IPC_CHANNELS.packages;

  ipcMain.handle(channels.inspectLocal, (_event, rawPath: unknown) =>
    inspectLocalPackage(filePathSchema.parse(rawPath)),
  );

  ipcMain.handle(channels.importLocal, async (_event, rawPath: unknown) => {
    const bundle = await parseLocalPackage(filePathSchema.parse(rawPath));
    const report = await deps.installBundle(
      bundle,
      deps.steamEnv(),
      deps.configRef() as AppConfig,
    );
    deps.emitLibraryUpdated();
    return report;
  });

  ipcMain.handle(
    channels.exportGame,
    (_event, rawAppId: unknown, rawOutputPath: unknown) =>
      exportGameZip(
        deps.steamEnv(),
        appIdSchema.parse(rawAppId),
        filePathSchema.parse(rawOutputPath),
      ),
  );

  ipcMain.handle(
    channels.batchExportGames,
    (_event, rawAppIds: unknown, rawOutputDir: unknown) =>
      batchExportGameZips(
        appIdsSchema.parse(rawAppIds),
        filePathSchema.parse(rawOutputDir),
        () => deps.steamEnv(),
      ),
  );
}
