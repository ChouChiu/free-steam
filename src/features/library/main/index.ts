import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { appIdSchema, dlcIdsSchema } from "@shared/ipc/schemas.ts";
import type { AppDatabase } from "@shared/main/db.ts";
import { steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import type {
  AppConfig,
  LibraryItem,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";

const NAME_COLLATOR = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});

export interface LibraryIpcDeps {
  db: AppDatabase;
  configRef: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  activeBackend: () => {
    listInstalled: (
      env: SteamEnvironment,
      config: AppConfig,
    ) => Promise<
      {
        app_id: number;
        depot_count: number;
        manifest_count: number;
        dlc_ids: number[];
      }[]
    >;
    updateDlcs: (
      env: SteamEnvironment,
      config: AppConfig,
      appId: number,
      dlcIds: number[],
    ) => Promise<void>;
    uninstall: (
      env: SteamEnvironment,
      config: AppConfig,
      appId: number,
    ) => Promise<void>;
  };
  emitLibraryUpdated: () => void;
}

export function registerLibraryIpc(deps: LibraryIpcDeps): void {
  const channels = IPC_CHANNELS.library;

  ipcMain.handle(channels.scan, async (): Promise<LibraryItem[]> => {
    const config = deps.configRef() as AppConfig;
    const installedGames = await deps
      .activeBackend()
      .listInstalled(deps.steamEnv(), config);
    if (!installedGames.length) return [];

    const metadataById = deps.db.getMetadataBatch(
      installedGames.map((game) => game.app_id),
    );
    const sourceByAppId = deps.db.getInstallSourcesForBackend(
      config.active_backend,
    );

    return installedGames
      .map((game) => {
        const meta = metadataById.get(game.app_id);
        return {
          app_id: game.app_id,
          name: meta?.name ?? `App ${game.app_id}`,
          header_url: meta?.header_url ?? steamHeaderUrl(game.app_id),
          short_description: meta?.short_description ?? "",
          release_date: meta?.release_date ?? "",
          depot_count: game.depot_count,
          manifest_count: game.manifest_count,
          installed_dlc_ids: game.dlc_ids,
          known_dlcs: meta?.dlcs ?? [],
          source_id: sourceByAppId.get(game.app_id) ?? "",
        };
      })
      .sort((a, b) => NAME_COLLATOR.compare(a.name, b.name));
  });

  ipcMain.handle(
    channels.updateDlcs,
    async (_event, rawAppId: unknown, rawDlcIds: unknown) => {
      await deps
        .activeBackend()
        .updateDlcs(
          deps.steamEnv(),
          deps.configRef() as AppConfig,
          appIdSchema.parse(rawAppId),
          dlcIdsSchema.parse(rawDlcIds),
        );
      deps.emitLibraryUpdated();
    },
  );

  ipcMain.handle(channels.uninstall, async (_event, rawAppId: unknown) => {
    const appId = appIdSchema.parse(rawAppId);
    const config = deps.configRef() as AppConfig;
    await deps.activeBackend().uninstall(deps.steamEnv(), config, appId);
    try {
      deps.db.deleteInstallRecord(appId, config.active_backend);
    } catch (error) {
      console.warn(
        `[library] Failed to delete install record for ${appId}:`,
        error,
      );
    }
    deps.emitLibraryUpdated();
  });
}
