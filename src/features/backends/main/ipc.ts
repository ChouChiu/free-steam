import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { backendIdSchema } from "@shared/ipc/schemas.ts";
import { createLimiter } from "@shared/main/concurrency.ts";
import type { TtlLruCache } from "@shared/main/lru.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import { restartSteam } from "@shared/steam/process.ts";
import type {
  AppConfig,
  BackendId,
  BackendUpdateInfo,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";
import type { BackendRegistry } from "./registry.ts";
import {
  checkBackendUpdate,
  installOrUpdateBackend,
  upstreamRepoFor,
} from "./updates.ts";

export interface BackendsIpcDeps {
  backends: BackendRegistry;
  updateCache: TtlLruCache<BackendId, BackendUpdateInfo>;
  http: HttpClientPool;
  setActiveBackend: (backendId: BackendId) => void;
  configRef: () => Readonly<AppConfig>;
  reloadConfig: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  redetectSteam: () => SteamEnvironment;
  emitLibraryUpdated: () => void;
}

export function registerBackendsIpc(deps: BackendsIpcDeps): void {
  const channels = IPC_CHANNELS.backends;

  const checkSingleUpdate = async (
    backendId: BackendId,
    forceRefresh = false,
  ): Promise<BackendUpdateInfo> => {
    const cached = !forceRefresh ? deps.updateCache.get(backendId) : undefined;
    if (cached) return cached;
    const info = await checkBackendUpdate(
      deps.http,
      backendId,
      deps.steamEnv(),
      deps.configRef() as AppConfig,
    );
    if (!info.error) deps.updateCache.set(backendId, info);
    return info;
  };

  ipcMain.handle(channels.list, () =>
    deps.backends.detectAll(deps.steamEnv(), deps.configRef() as AppConfig),
  );
  ipcMain.handle(channels.getSteamEnvironment, () => deps.steamEnv());
  ipcMain.handle(channels.redetectSteam, () => deps.redetectSteam());
  ipcMain.handle(channels.activate, (_event, rawBackendId: unknown) => {
    deps.setActiveBackend(backendIdSchema.parse(rawBackendId));
    deps.reloadConfig();
    deps.emitLibraryUpdated();
  });
  ipcMain.handle(channels.restartSteam, () =>
    restartSteam(deps.steamEnv(), deps.configRef()),
  );
  ipcMain.handle(
    channels.checkUpdate,
    (_event, rawBackendId: unknown, forceRefresh = false) =>
      checkSingleUpdate(
        backendIdSchema.parse(rawBackendId),
        Boolean(forceRefresh),
      ),
  );
  ipcMain.handle(channels.checkAllUpdates, () => {
    const limit = createLimiter(4);
    return Promise.all(
      deps.backends
        .supportedIds()
        .filter((id) => upstreamRepoFor(id))
        .map((id) => limit(() => checkSingleUpdate(id))),
    );
  });
  ipcMain.handle(
    channels.installOrUpdate,
    async (_event, rawBackendId: unknown) => {
      const backendId = backendIdSchema.parse(rawBackendId);
      const result = await installOrUpdateBackend(
        deps.http,
        backendId,
        deps.steamEnv(),
        deps.configRef() as AppConfig,
        deps.updateCache.get(backendId),
      );
      deps.updateCache.delete(backendId);
      deps.redetectSteam();
      deps.emitLibraryUpdated();
      return result;
    },
  );
}
