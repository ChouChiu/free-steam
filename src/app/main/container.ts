import {
  BACKEND_DISPLAY_NAMES,
  BackendRegistry,
  clearLuaScanCache,
  createUpdateCache,
} from "@features/backends/main/index.ts";
import {
  DiscoverCaches,
  DiscoverService,
} from "@features/discover/main/index.ts";
import { subscribeSystemAccentColor } from "@features/shell/main/index.ts";
import {
  fetchManifestBundle,
  getDefaultSources,
} from "@features/sources/main/index.ts";
import {
  installBundleToActiveBackend,
  TaskStore,
} from "@features/tasks/main/index.ts";
import { CoverCache } from "@shared/main/coverCache.ts";
import { AppDatabase } from "@shared/main/db.ts";
import { HttpClientPool } from "@shared/main/net.ts";
import { defaultCoverCacheDir, defaultDbPath } from "@shared/main/paths.ts";
import {
  createSteamEnvironment,
  detectSteamEnvironment,
} from "@shared/steam/detect.ts";
import type {
  AppConfig,
  SteamEnvironment,
  TaskItem,
} from "@shared/types/index.ts";
import pLimit from "p-limit";

const MAX_CONCURRENT_INSTALLS = 4;

export interface EventSink {
  taskUpdated: (task: TaskItem) => void;
  tasksCleared: (remaining: TaskItem[]) => void;
  libraryUpdated: () => void;
  accentColorChanged: (hex: string | null) => void;
}

const NOOP_SINK: EventSink = {
  taskUpdated: () => {},
  tasksCleared: () => {},
  libraryUpdated: () => {},
  accentColorChanged: () => {},
};

/**
 * Composition root wiring shared SQLite/HTTP infrastructure and vertical feature
 * slices through narrow interfaces. Zero cross-feature internal imports.
 */
export function createAppContainer() {
  const db = AppDatabase.open(defaultDbPath());
  let config: Readonly<AppConfig> = db.loadConfig(getDefaultSources);
  const backends = new BackendRegistry();

  let steamEnvState: SteamEnvironment =
    detectSteamEnvironment(config.steam_path_override) ??
    createSteamEnvironment("", false);

  const activeAdapter = backends.get(config.active_backend);
  if (!backends.isSupportedOnCurrentOs(activeAdapter.platform)) {
    const recommended = backends.recommend(steamEnvState, config as AppConfig);
    db.setActiveBackend(recommended);
    config = Object.freeze({ ...config, active_backend: recommended });
  } else {
    config = Object.freeze(config);
  }

  const http = new HttpClientPool();
  const covers = new CoverCache(defaultCoverCacheDir());
  const installLimit = pLimit(MAX_CONCURRENT_INSTALLS);
  const discoverCaches = new DiscoverCaches();
  const discoverService = new DiscoverService(http, db, discoverCaches);
  const updateCache = createUpdateCache();
  const taskStore = new TaskStore(db);

  let sink: EventSink = NOOP_SINK;

  const configRef = (): Readonly<AppConfig> => config;
  const reloadConfig = (): Readonly<AppConfig> => {
    config = Object.freeze(db.loadConfig(getDefaultSources));
    return config;
  };
  const setConfigLocal = (next: AppConfig): Readonly<AppConfig> => {
    config = Object.freeze(next);
    return config;
  };

  const steamEnv = (): SteamEnvironment => ({ ...steamEnvState });
  const redetectSteam = (): SteamEnvironment => {
    steamEnvState =
      detectSteamEnvironment(config.steam_path_override) ??
      createSteamEnvironment("", false);
    return { ...steamEnvState };
  };

  const installToBackend = (
    env: SteamEnvironment,
    cfg: AppConfig,
    payload: Parameters<ReturnType<BackendRegistry["get"]>["install"]>[2],
  ) => backends.get(cfg.active_backend).install(env, cfg, payload);

  let libraryUpdateTimer: ReturnType<typeof setTimeout> | null = null;
  const clearLibraryUpdateTimer = () => {
    if (libraryUpdateTimer) {
      clearTimeout(libraryUpdateTimer);
      libraryUpdateTimer = null;
    }
  };
  const emitLibraryUpdated = () => {
    clearLibraryUpdateTimer();
    libraryUpdateTimer = setTimeout(() => {
      libraryUpdateTimer = null;
      sink.libraryUpdated();
    }, 250);
    libraryUpdateTimer.unref?.();
  };
  const emitTaskUpdated = (task: TaskItem) => sink.taskUpdated(task);
  const emitTasksCleared = (remaining: TaskItem[]) =>
    sink.tasksCleared(remaining);
  const emitAccentColorChanged = (hex: string | null) =>
    sink.accentColorChanged(hex);

  return {
    db,
    http,
    covers,
    backends,
    updateCache,
    taskStore,
    installLimit,
    discoverService,
    configRef,
    reloadConfig,
    setConfigLocal,
    steamEnv,
    redetectSteam,
    subscribeAccentColor: subscribeSystemAccentColor,
    setEventSink(next: EventSink) {
      sink = next;
    },
    proxyUrl: () => config.proxy_url,
    emitAccentColorChanged,
    libraryCtx: {
      db,
      configRef,
      steamEnv,
      listInstalled: (env: SteamEnvironment, cfg: AppConfig) =>
        backends.get(cfg.active_backend).listInstalled(env, cfg),
      updateDlcs: (
        env: SteamEnvironment,
        cfg: AppConfig,
        appId: number,
        dlcIds: number[],
      ) => backends.get(cfg.active_backend).updateDlcs(env, cfg, appId, dlcIds),
      uninstall: (env: SteamEnvironment, cfg: AppConfig, appId: number) =>
        backends.get(cfg.active_backend).uninstall(env, cfg, appId),
      emitLibraryUpdated,
    },
    discoverCtx: {
      service: discoverService,
      db,
      configRef,
    },
    installerCtx: {
      taskStore,
      installLimit,
      configRef,
      steamEnv,
      db,
      fetchBundle: (
        cfg: AppConfig,
        appId: number,
        preferredSourceId: string | null,
        onProgress: (msg: string) => void,
      ) =>
        fetchManifestBundle(
          http,
          db,
          cfg,
          appId,
          preferredSourceId,
          onProgress,
        ),
      installToBackend,
      emitTaskUpdated,
      emitTasksCleared,
      emitLibraryUpdated,
    },
    packagesCtx: {
      configRef,
      steamEnv,
      installBundle: (
        bundle: Parameters<typeof installBundleToActiveBackend>[0],
        env: SteamEnvironment,
        cfg: AppConfig,
      ) =>
        installBundleToActiveBackend(
          bundle,
          null,
          installToBackend,
          env,
          cfg,
          db,
        ),
      emitLibraryUpdated,
    },
    sourcesCtx: {
      http,
      db,
      configRef,
      reloadConfig,
    },
    backendsCtx: {
      backends,
      updateCache,
      http,
      db,
      configRef,
      reloadConfig,
      steamEnv,
      redetectSteam,
      emitLibraryUpdated,
    },
    settingsCtx: {
      db,
      configRef,
      reloadConfig,
      steamEnv,
      redetectSteam,
      invalidateHttp: () => http.invalidate(),
      backendLookup: {
        displayName: (id: keyof typeof BACKEND_DISPLAY_NAMES) =>
          BACKEND_DISPLAY_NAMES[id],
        detect: (env: SteamEnvironment, cfg: AppConfig) =>
          backends.get(cfg.active_backend).detect(env, cfg),
      },
    },
    trimMemory() {
      covers.clearMemory();
      discoverCaches.clear();
      updateCache.clear();
      clearLuaScanCache();
      db.shrinkMemory();
    },
    dispose() {
      clearLibraryUpdateTimer();
      covers.clearMemory();
      discoverCaches.clear();
      updateCache.clear();
      clearLuaScanCache();
      http.dispose();
      db.close();
    },
  };
}

export type AppContainer = ReturnType<typeof createAppContainer>;
