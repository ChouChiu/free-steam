import {
  BackendRegistry,
  clearLuaScanCache,
  createUpdateCache,
} from "@features/backends/main/index.ts";
import { DiscoverService } from "@features/discover/main/index.ts";
import {
  fetchManifestBundle,
  getDefaultSources,
} from "@features/sources/main/index.ts";
import {
  installBundleToActiveBackend,
  TaskStore,
} from "@features/tasks/main/index.ts";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { CoverCache } from "@shared/main/coverCache.ts";
import { AppDatabase } from "@shared/main/db.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import { HttpClientPool } from "@shared/main/net.ts";
import { defaultCoverCacheDir, defaultDbPath } from "@shared/main/paths.ts";
import {
  createSteamEnvironment,
  detectSteamEnvironment,
} from "@shared/steam/detect.ts";
import type {
  AppConfig,
  InstallReport,
  SteamEnvironment,
  TaskItem,
} from "@shared/types/index.ts";
import pLimit, { type LimitFunction } from "p-limit";

export type RendererEmitter = (channel: string, payload?: unknown) => void;

export interface MainContainer {
  db: AppDatabase;
  http: HttpClientPool;
  covers: CoverCache;
  backends: BackendRegistry;
  updateCache: ReturnType<typeof createUpdateCache>;
  taskStore: TaskStore;
  discoverService: DiscoverService;
  installLimit: LimitFunction;
  configRef: () => Readonly<AppConfig>;
  reloadConfig: () => Readonly<AppConfig>;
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
  trimMemory: () => void;
  dispose: () => void;
}

export function createMainContainer(emit: RendererEmitter): MainContainer {
  const db = AppDatabase.open(defaultDbPath());
  let config: Readonly<AppConfig> = db.loadConfig(getDefaultSources);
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
    db.setActiveBackend(recommended);
    config = Object.freeze({ ...config, active_backend: recommended });
  } else {
    config = Object.freeze(config);
  }

  const http = new HttpClientPool();
  const covers = new CoverCache(defaultCoverCacheDir());
  const discoverService = new DiscoverService(http, db);
  const updateCache = createUpdateCache();
  const taskStore = new TaskStore(db);
  let libraryDebounceTimer: ReturnType<typeof setTimeout> | null = null;

  const trimMemory = () => {
    covers.clearMemory();
    discoverService.clearCaches();
    updateCache.clear();
    clearLuaScanCache();
    db.shrinkMemory();
  };

  const installToBackend: MainContainer["installToBackend"] = (
    env,
    cfg,
    payload,
  ) => backends.get(cfg.active_backend).install(env, cfg, payload);

  return {
    db,
    http,
    covers,
    backends,
    updateCache,
    taskStore,
    discoverService,
    installLimit: pLimit(4),
    configRef: () => config,
    reloadConfig: () => {
      config = Object.freeze(db.loadConfig(getDefaultSources));
      return config;
    },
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
      fetchManifestBundle(http, db, cfg, appId, preferredSourceId, onProgress),
    installToBackend,
    installBundle: (bundle, env, cfg) =>
      installBundleToActiveBackend(
        bundle,
        null,
        installToBackend,
        env,
        cfg,
        db,
      ),
    trimMemory,
    dispose: () => {
      if (libraryDebounceTimer) {
        clearTimeout(libraryDebounceTimer);
        libraryDebounceTimer = null;
      }
      trimMemory();
      http.dispose();
      db.close();
    },
  };
}
