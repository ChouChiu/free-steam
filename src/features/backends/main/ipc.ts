import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { backendIdSchema } from "@shared/ipc/schemas.ts";
import type { AppDatabase } from "@shared/main/db.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import { restartSteam } from "@shared/steam/process.ts";
import type {
  AppConfig,
  BackendId,
  BackendUpdateInfo,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";
import type { LRUCache } from "lru-cache";
import pLimit from "p-limit";
import type { BackendRegistry } from "./registry.ts";
import { installOrUpdateBackend } from "./updates/installer.ts";
import {
  checkBackendUpdate,
  upstreamRepoFor,
} from "./updates/releaseChecker.ts";

const UPDATE_CHECK_CONCURRENCY = 4;

export interface BackendsIpcContext {
  backends: BackendRegistry;
  updateCache: LRUCache<BackendId, BackendUpdateInfo>;
  http: HttpClientPool;
  db: AppDatabase;
  configRef: () => Readonly<AppConfig>;
  reloadConfig: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  redetectSteam: () => SteamEnvironment;
  emitLibraryUpdated: () => void;
}

export function registerBackendsIpc(ctx: BackendsIpcContext): void {
  ipcMain.handle(IPC_CHANNELS.backends.list, () =>
    ctx.backends.detectAll(ctx.steamEnv(), ctx.configRef() as AppConfig),
  );

  ipcMain.handle(IPC_CHANNELS.backends.getSteamEnvironment, () =>
    ctx.steamEnv(),
  );

  ipcMain.handle(IPC_CHANNELS.backends.redetectSteam, () =>
    ctx.redetectSteam(),
  );

  ipcMain.handle(
    IPC_CHANNELS.backends.activate,
    (_event, rawBackendId: unknown) => {
      const backendId = backendIdSchema.parse(rawBackendId);
      ctx.db.setActiveBackend(backendId);
      ctx.reloadConfig();
      ctx.emitLibraryUpdated();
    },
  );

  ipcMain.handle(IPC_CHANNELS.backends.restartSteam, () =>
    restartSteam(ctx.steamEnv(), ctx.configRef()),
  );

  ipcMain.handle(
    IPC_CHANNELS.backends.checkUpdate,
    async (_event, rawBackendId: unknown, forceRefresh = false) => {
      const backendId = backendIdSchema.parse(rawBackendId);
      if (!forceRefresh) {
        const cached = ctx.updateCache.get(backendId);
        if (cached) return cached;
      }
      const info = await checkBackendUpdate(
        ctx.http,
        backendId,
        ctx.steamEnv(),
        ctx.configRef() as AppConfig,
      );
      if (!info.error) ctx.updateCache.set(backendId, info);
      return info;
    },
  );

  ipcMain.handle(IPC_CHANNELS.backends.checkAllUpdates, async () => {
    const cfg = ctx.configRef() as AppConfig;
    const env = ctx.steamEnv();
    const ids = ctx.backends
      .supportedIds()
      .filter((id) => upstreamRepoFor(id) !== null);
    const limit = pLimit(UPDATE_CHECK_CONCURRENCY);
    return Promise.all(
      ids.map((id) =>
        limit(async () => {
          const cached = ctx.updateCache.get(id);
          if (cached) return cached;
          const info = await checkBackendUpdate(ctx.http, id, env, cfg);
          if (!info.error) ctx.updateCache.set(id, info);
          return info;
        }),
      ),
    );
  });

  ipcMain.handle(
    IPC_CHANNELS.backends.installOrUpdate,
    async (_event, rawBackendId: unknown) => {
      const backendId = backendIdSchema.parse(rawBackendId);
      const cached = ctx.updateCache.get(backendId);
      const result = await installOrUpdateBackend(
        ctx.http,
        backendId,
        ctx.steamEnv(),
        ctx.configRef() as AppConfig,
        cached,
      );
      ctx.updateCache.delete(backendId);
      ctx.redetectSteam();
      ctx.emitLibraryUpdated();
      return result;
    },
  );
}
