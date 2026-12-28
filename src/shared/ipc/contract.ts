import type * as z from "zod/mini";
import type * as Types from "../types/index.ts";
import type * as Schemas from "./schemas.ts";

export type DialogFilter = z.infer<typeof Schemas.dialogFilterSchema>;
export type OpenDialogOptions = NonNullable<
  z.infer<typeof Schemas.openDialogOptionsSchema>
>;
export type SaveDialogOptions = NonNullable<
  z.infer<typeof Schemas.saveDialogOptionsSchema>
>;
export type InstallGameParams = z.infer<typeof Schemas.installGameParamsSchema>;
export type CompleteDlcsParams = z.infer<
  typeof Schemas.completeDlcsParamsSchema
>;
export type BatchInstallGamesParams = z.infer<
  typeof Schemas.batchInstallParamsSchema
>;
export type AddSourceParams = z.infer<typeof Schemas.addSourceParamsSchema>;
export type UpdateSourceParams = z.infer<
  typeof Schemas.updateSourceParamsSchema
>;

export type Unsubscribe = () => void;
type EventSubscriber<Payload = void> = (
  listener: (payload: Payload) => void,
) => Unsubscribe;

export interface DesktopApi {
  library: {
    scan: () => Promise<Types.LibraryItem[]>;
    updateDlcs: (appId: number, dlcIds: number[]) => Promise<void>;
    completeDlcs: (
      params: CompleteDlcsParams,
    ) => Promise<Types.DlcCompletionResult>;
    uninstall: (appId: number) => Promise<void>;
  };
  discover: {
    searchStore: (query: string) => Promise<Types.StoreGameSummary[]>;
    getGameDetail: (
      appId: number,
      forceRefresh?: boolean,
    ) => Promise<Types.StoreGameDetail>;
    getFeaturedFeed: () => Promise<Types.FeaturedFeed>;
    listSearchHistory: () => Promise<string[]>;
    addSearchHistory: (query: string) => Promise<string[]>;
    clearSearchHistory: () => Promise<string[]>;
  };
  tasks: {
    list: () => Promise<Types.TaskItem[]>;
    installGame: (params: InstallGameParams) => Promise<Types.TaskItem>;
    batchInstallGames: (
      params: BatchInstallGamesParams,
    ) => Promise<Types.TaskItem[]>;
    retry: (taskId: string) => Promise<Types.TaskItem>;
    retryFallback: (taskId: string) => Promise<Types.TaskItem>;
    clearFinished: () => Promise<Types.TaskItem[]>;
  };
  packages: {
    inspectLocal: (filePath: string) => Promise<Types.PackagePreview>;
    importLocal: (filePath: string) => Promise<Types.InstallReport>;
    exportGame: (appId: number, outputPath: string) => Promise<number>;
    batchExportGames: (
      appIds: number[],
      outputDir: string,
    ) => Promise<Types.BatchExportItemResult[]>;
  };
  sources: {
    list: () => Promise<Types.SourceConfig[]>;
    getHealth: () => Promise<Types.SourceHealth[]>;
    autoSortByHealth: () => Promise<Types.SourceConfig[]>;
    add: (params: AddSourceParams) => Promise<Types.SourceConfig[]>;
    update: (params: UpdateSourceParams) => Promise<Types.SourceConfig[]>;
    remove: (sourceId: string) => Promise<Types.SourceConfig[]>;
    toggle: (
      sourceId: string,
      enabled: boolean,
    ) => Promise<Types.SourceConfig[]>;
    move: (sourceId: string, delta: number) => Promise<Types.SourceConfig[]>;
    reorder: (sourceIds: string[]) => Promise<Types.SourceConfig[]>;
    ping: (sourceId: string) => Promise<Types.ProbeResult>;
    pingAll: () => Promise<Types.ProbeResult[]>;
    resetDefaults: () => Promise<Types.SourceConfig[]>;
  };
  backends: {
    list: () => Promise<Types.BackendStatus[]>;
    getSteamEnvironment: () => Promise<Types.SteamEnvironment>;
    redetectSteam: () => Promise<Types.SteamEnvironment>;
    activate: (backendId: Types.BackendId) => Promise<void>;
    restartSteam: () => Promise<string>;
    checkUpdate: (
      backendId: Types.BackendId,
      forceRefresh?: boolean,
    ) => Promise<Types.BackendUpdateInfo>;
    checkAllUpdates: () => Promise<Types.BackendUpdateInfo[]>;
    installOrUpdate: (
      backendId: Types.BackendId,
    ) => Promise<Types.BackendInstallResult>;
  };
  settings: {
    get: () => Promise<Types.AppConfig>;
    save: (patch: Types.SettingsPatch) => Promise<Types.AppConfig>;
    getHealthReport: () => Promise<Types.HealthReport>;
  };
  updater: {
    getState: () => Promise<Types.AppUpdateState>;
    check: () => Promise<Types.AppUpdateState>;
    download: () => Promise<Types.AppUpdateState>;
    apply: () => Promise<void>;
  };
  system: {
    openDialog: (options?: OpenDialogOptions) => Promise<string | null>;
    saveDialog: (options?: SaveDialogOptions) => Promise<string | null>;
    openExternalUrl: (url: string) => Promise<void>;
    getAccentColor: () => Promise<string | null>;
    getPathForFile: (file: File) => string;
    clearRendererCache?: () => void;
  };
  events: {
    onTaskUpdated: EventSubscriber<Types.TaskItem>;
    onTasksCleared: EventSubscriber<Types.TaskItem[]>;
    onLibraryUpdated: (listener: () => void) => Unsubscribe;
    onAccentColorChanged: EventSubscriber<string | null>;
    onMemoryTrim: (listener: () => void) => Unsubscribe;
    onAppUpdateState: EventSubscriber<Types.AppUpdateState>;
  };
}
