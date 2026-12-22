import type {
  AppConfig,
  BackendId,
  BackendInstallResult,
  BackendStatus,
  BackendUpdateInfo,
  BatchExportItemResult,
  BatchInstallInput,
  FeaturedFeed,
  HealthReport,
  InstallReport,
  LibraryItem,
  PackagePreview,
  ProbeResult,
  SettingsPatch,
  SourceConfig,
  SourceHealth,
  SourceKind,
  SteamEnvironment,
  StoreGameDetail,
  StoreGameSummary,
  TaskItem,
} from "../types/index.ts";

export interface DialogFilter {
  name: string;
  extensions: string[];
}

export interface OpenDialogOptions {
  multiple?: boolean;
  directory?: boolean;
  defaultPath?: string;
  filters?: DialogFilter[];
}

export interface SaveDialogOptions {
  defaultPath?: string;
  filters?: DialogFilter[];
}

export interface InstallGameParams {
  appId: number;
  gameName: string;
  action?: "install" | "update";
  preferredSourceId?: string | null;
  dlcIds?: number[];
}

export interface BatchInstallGamesParams {
  items: BatchInstallInput[];
  action?: "install" | "update";
}

export interface AddSourceParams {
  name: string;
  url: string;
  apiKey?: string | null;
  kind: SourceKind;
}

export interface UpdateSourceParams {
  sourceId: string;
  name: string;
  url: string;
  apiKey?: string | null;
  kind: SourceKind;
}

export type Unsubscribe = () => void;

export interface DesktopApi {
  library: {
    scan: () => Promise<LibraryItem[]>;
    updateDlcs: (appId: number, dlcIds: number[]) => Promise<void>;
    uninstall: (appId: number) => Promise<void>;
  };
  discover: {
    searchStore: (query: string) => Promise<StoreGameSummary[]>;
    getGameDetail: (
      appId: number,
      forceRefresh?: boolean,
    ) => Promise<StoreGameDetail>;
    getFeaturedFeed: () => Promise<FeaturedFeed>;
    listSearchHistory: () => Promise<string[]>;
    addSearchHistory: (query: string) => Promise<string[]>;
    clearSearchHistory: () => Promise<string[]>;
  };
  tasks: {
    list: () => Promise<TaskItem[]>;
    installGame: (params: InstallGameParams) => Promise<TaskItem>;
    batchInstallGames: (params: BatchInstallGamesParams) => Promise<TaskItem[]>;
    retry: (taskId: string) => Promise<TaskItem>;
    retryFallback: (taskId: string) => Promise<TaskItem>;
    clearFinished: () => Promise<TaskItem[]>;
  };
  packages: {
    inspectLocal: (path: string) => Promise<PackagePreview>;
    importLocal: (path: string) => Promise<InstallReport>;
    exportGame: (appId: number, outputPath: string) => Promise<number>;
    batchExportGames: (
      appIds: number[],
      outputDir: string,
    ) => Promise<BatchExportItemResult[]>;
  };
  sources: {
    list: () => Promise<SourceConfig[]>;
    getHealth: () => Promise<SourceHealth[]>;
    autoSortByHealth: () => Promise<SourceConfig[]>;
    add: (params: AddSourceParams) => Promise<SourceConfig[]>;
    update: (params: UpdateSourceParams) => Promise<SourceConfig[]>;
    remove: (sourceId: string) => Promise<SourceConfig[]>;
    toggle: (sourceId: string, enabled: boolean) => Promise<SourceConfig[]>;
    move: (sourceId: string, delta: number) => Promise<SourceConfig[]>;
    reorder: (sourceIds: string[]) => Promise<SourceConfig[]>;
    ping: (sourceId: string) => Promise<ProbeResult>;
    pingAll: () => Promise<ProbeResult[]>;
    resetDefaults: () => Promise<SourceConfig[]>;
  };
  backends: {
    list: () => Promise<BackendStatus[]>;
    getSteamEnvironment: () => Promise<SteamEnvironment>;
    redetectSteam: () => Promise<SteamEnvironment>;
    activate: (backendId: BackendId) => Promise<void>;
    restartSteam: () => Promise<string>;
    checkUpdate: (
      backendId: BackendId,
      forceRefresh?: boolean,
    ) => Promise<BackendUpdateInfo>;
    checkAllUpdates: () => Promise<BackendUpdateInfo[]>;
    installOrUpdate: (backendId: BackendId) => Promise<BackendInstallResult>;
  };
  settings: {
    get: () => Promise<AppConfig>;
    save: (patch: SettingsPatch) => Promise<AppConfig>;
    getHealthReport: () => Promise<HealthReport>;
  };
  system: {
    openDialog: (options?: OpenDialogOptions) => Promise<string | null>;
    saveDialog: (options?: SaveDialogOptions) => Promise<string | null>;
    openExternalUrl: (url: string) => Promise<void>;
    getAccentColor: () => Promise<string | null>;
    getPathForFile: (file: File) => string;
  };
  events: {
    onTaskUpdated: (handler: (task: TaskItem) => void) => Unsubscribe;
    onTasksCleared: (handler: (remaining: TaskItem[]) => void) => Unsubscribe;
    onLibraryUpdated: (handler: () => void) => Unsubscribe;
    onAccentColorChanged: (
      handler: (hex: string | null) => void,
    ) => Unsubscribe;
    onMemoryTrim: (handler: () => void) => Unsubscribe;
  };
}
