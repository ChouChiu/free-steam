import {
  BackendRegistry,
  clearLuaScanCache,
  createUpdateCache,
} from "@features/backends/main/index.ts";
import {
  DiscoverRepo,
  DiscoverService,
} from "@features/discover/main/index.ts";
import { LibraryRepo } from "@features/library/main/index.ts";
import { SettingsRepo } from "@features/settings/main/index.ts";
import {
  clearAppAccessTokenCache,
  clearSteamCdnCaches,
  clearSteamLuaCaches,
  DEFAULT_SOURCES_REVISION,
  DEPRECATED_BUILTIN_SOURCE_IDS,
  fetchDlcCompletionBundle,
  fetchManifestBundle,
  getDefaultSourceSeeds,
  SourcesRepo,
} from "@features/sources/main/index.ts";
import {
  installBundleToActiveBackend,
  TaskStore,
  TasksRepo,
} from "@features/tasks/main/index.ts";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { createLimiter, type LimitFunction } from "@shared/main/concurrency.ts";
import { CoverCache } from "@shared/main/coverCache.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import { HttpClientPool } from "@shared/main/net.ts";
import { defaultCoverCacheDir, defaultDbPath } from "@shared/main/paths.ts";
import { SqliteConnection } from "@shared/main/sqlite.ts";
import {
  createSteamEnvironment,
  detectSteamEnvironment,
} from "@shared/steam/detect.ts";
import { clearSteamcmdCache } from "@shared/steam/steamcmd.ts";
import type {
  AppConfig,
  BackendId,
  DlcCompletionResult,
  InstallReport,
  SteamEnvironment,
  StoreGameDetail,
  TaskItem,
} from "@shared/types/index.ts";

export type RendererEmitter = (channel: string, payload?: unknown) => void;

export interface MainContainer {
  settingsRepo: SettingsRepo;
  sourcesRepo: SourcesRepo;
  libraryRepo: LibraryRepo;
  discoverRepo: DiscoverRepo;
  tasksRepo: TasksRepo;
  http: HttpClientPool;
  covers: CoverCache;
  backends: BackendRegistry;
  updateCache: ReturnType<typeof createUpdateCache>;
  taskStore: TaskStore;
  discoverService: DiscoverService;
  installLimit: LimitFunction;
  configRef: () => Readonly<AppConfig>;
  reloadConfig: () => Readonly<AppConfig>;
  setActiveBackend: (backendId: BackendId) => void;
  getMetadataBatch: (appIds: number[]) => Map<number, StoreGameDetail>;
  recordInstall: (record: {
    app_id: number;
    backend_id: string;
    source_id: string;
    manifest_summary_json: string;
    installed_at: number;
  }) => void;
  steamEnv: () => SteamEnvironment;
  redetectSteam: () => SteamEnvironment;
  activeBackend: () => ReturnType<BackendRegistry["get"]>;
  emitTaskUpdated: (task: TaskItem) => void;
  emitTasksCleared: (remaining: TaskItem[]) => void;
  emitLibraryUpdated: () => void;
  fetchBundle: (
    config: AppConfig,
    appId: number,
    preferredSourceId: string | null,
    onProgress: (message: string) => void,
  ) => Promise<ManifestBundle>;
  installToBackend: (
    env: SteamEnvironment,
    config: AppConfig,
    payload: Pick<ManifestBundle, "app_id" | "depots" | "dlc_ids" | "tokens">,
  ) => Promise<{ app_id: number; files_written: number; message: string }>;
  installBundle: (
    bundle: ManifestBundle,
    env: SteamEnvironment,
    config: AppConfig,
  ) => Promise<InstallReport>;
  completeDlcs: (
    appId: number,
    dlcIds?: number[],
  ) => Promise<DlcCompletionResult>;
  trimMemory: () => void;
  dispose: () => void;
}

export function createMainContainer(emit: RendererEmitter): MainContainer {
  const conn = SqliteConnection.open(defaultDbPath());
  const settingsRepo = new SettingsRepo(conn);
  const sourcesRepo = new SourcesRepo(conn);
  const libraryRepo = new LibraryRepo(conn);
  const discoverRepo = new DiscoverRepo(conn);
  const tasksRepo = new TasksRepo(conn);

  const loadConfig = (): AppConfig => {
    sourcesRepo.syncBuiltinDefaults(
      getDefaultSourceSeeds(),
      DEFAULT_SOURCES_REVISION,
      DEPRECATED_BUILTIN_SOURCE_IDS,
    );
    return settingsRepo.loadConfig(sourcesRepo.listSources());
  };

  let config: Readonly<AppConfig> = loadConfig();
  const backends = new BackendRegistry();
  let steamEnvironment =
    detectSteamEnvironment(config.steam_path_override) ??
    createSteamEnvironment("", false);

  if (
    !backends.isSupportedOnCurrentOs(
      backends.get(config.active_backend).platform,
    )
  ) {
    const recommended = backends.recommend(
      steamEnvironment,
      config as AppConfig,
    );
    settingsRepo.setActiveBackend(recommended);
    config = Object.freeze({ ...config, active_backend: recommended });
  } else {
    config = Object.freeze(config);
  }

  const http = new HttpClientPool();
  const covers = new CoverCache(defaultCoverCacheDir());
  const discoverService = new DiscoverService(http, discoverRepo);
  const updateCache = createUpdateCache();
  const taskStore = new TaskStore(tasksRepo);
  let libraryDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  const trimMemory = () => {
    updateCache.pruneExpired();
    http.trimIdle();
  };

  const installToBackend: MainContainer["installToBackend"] = (
    env,
    cfg,
    payload,
  ) => backends.get(cfg.active_backend).install(env, cfg, payload);

  const recordInstall: MainContainer["recordInstall"] = (record) =>
    libraryRepo.upsertInstallRecord(record);

  return {
    settingsRepo,
    sourcesRepo,
    libraryRepo,
    discoverRepo,
    tasksRepo,
    http,
    covers,
    backends,
    updateCache,
    taskStore,
    discoverService,
    installLimit: createLimiter(4),
    configRef: () => config,
    reloadConfig: () => {
      config = Object.freeze(loadConfig());
      return config;
    },
    setActiveBackend: (backendId) => settingsRepo.setActiveBackend(backendId),
    getMetadataBatch: (appIds) => discoverRepo.getMetadataBatch(appIds),
    recordInstall,
    steamEnv: () => ({ ...steamEnvironment }),
    redetectSteam: () => {
      steamEnvironment =
        detectSteamEnvironment(config.steam_path_override) ??
        createSteamEnvironment("", false);
      return { ...steamEnvironment };
    },
    activeBackend: () => backends.get(config.active_backend),
    emitTaskUpdated: (task) => emit(IPC_CHANNELS.events.taskUpdated, task),
    emitTasksCleared: (remaining) =>
      emit(IPC_CHANNELS.events.tasksCleared, remaining),
    emitLibraryUpdated: () => {
      if (libraryDebounceTimer) clearTimeout(libraryDebounceTimer);
      libraryDebounceTimer = setTimeout(() => {
        libraryDebounceTimer = null;
        emit(IPC_CHANNELS.events.libraryUpdated);
      }, 250);
      libraryDebounceTimer.unref?.();
    },
    fetchBundle: (cfg, appId, preferredSourceId, onProgress) =>
      fetchManifestBundle(
        http,
        sourcesRepo,
        cfg,
        appId,
        preferredSourceId,
        onProgress,
      ),
    installToBackend,
    installBundle: (bundle, env, cfg) =>
      installBundleToActiveBackend(
        bundle,
        null,
        installToBackend,
        env,
        cfg,
        recordInstall,
      ),
    completeDlcs: async (appId, dlcIds) => {
      const cfg = config as AppConfig;
      const bundle = await fetchDlcCompletionBundle(
        http,
        sourcesRepo,
        cfg,
        appId,
        dlcIds?.length ? dlcIds : null,
      );
      const merged = await backends
        .get(cfg.active_backend)
        .mergeDlcs({ ...steamEnvironment }, cfg, bundle, {
          replaceDlcIds: Boolean(dlcIds?.length),
        });
      return {
        app_id: appId,
        dlc_count: bundle.dlc_ids.length,
        added_depots: merged.added_depots,
        manifests_written: merged.manifests_written,
        message: merged.message,
      };
    },
    trimMemory,
    dispose: () => {
      if (libraryDebounceTimer) {
        clearTimeout(libraryDebounceTimer);
        libraryDebounceTimer = null;
      }
      covers.clearMemory();
      discoverService.clearCaches();
      updateCache.clear();
      clearLuaScanCache();
      clearSteamcmdCache();
      clearAppAccessTokenCache();
      clearSteamLuaCaches();
      clearSteamCdnCaches();
      http.dispose();
      conn.close();
    },
  };
}
