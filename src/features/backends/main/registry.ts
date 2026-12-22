import type {
  AppConfig,
  BackendId,
  BackendPlatform,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import backendCatalog from "./backendCatalog.json";
import {
  LuaPluginAdapter,
  ManualExportAdapter,
  MillenniumAdapter,
  SlsSteamMoonAdapter,
} from "./luaBackends.ts";
import { type BackendAdapter, isPlatformSupportedOn } from "./types.ts";
import { GreenLumaAdapter, SlsSteamAdapter } from "./vdfBackends.ts";

export class BackendRegistry {
  private readonly adapters: readonly BackendAdapter[] = [
    SlsSteamMoonAdapter,
    SlsSteamAdapter,
    MillenniumAdapter,
    LuaPluginAdapter,
    GreenLumaAdapter,
    ManualExportAdapter,
  ];

  get(id: BackendId): BackendAdapter {
    return (
      this.adapters.find((adapter) => adapter.id === id) ?? ManualExportAdapter
    );
  }

  isSupportedOnCurrentOs(platform: BackendPlatform): boolean {
    return isPlatformSupportedOn(platform, process.platform);
  }

  supportedIds(): BackendId[] {
    return this.adapters
      .filter((adapter) => this.isSupportedOnCurrentOs(adapter.platform))
      .map((adapter) => adapter.id);
  }

  detectAll(env: SteamEnvironment, config: AppConfig): BackendStatus[] {
    return this.adapters
      .filter((adapter) => this.isSupportedOnCurrentOs(adapter.platform))
      .map((adapter) => adapter.detect(env, config));
  }

  recommend(env: SteamEnvironment, config: AppConfig): BackendId {
    const statuses = this.detectAll(env, config);
    const preferredOrder = (
      process.platform === "linux"
        ? backendCatalog.recommendedOrder.linux
        : process.platform === "win32"
          ? backendCatalog.recommendedOrder.win32
          : backendCatalog.recommendedOrder.default
    ) as BackendId[];

    return (
      preferredOrder.find((id) =>
        statuses.some((status) => status.id === id && status.ready),
      ) ?? preferredOrder[0]
    );
  }
}
