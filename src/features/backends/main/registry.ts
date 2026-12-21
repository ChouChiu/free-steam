import type {
  AppConfig,
  BackendId,
  BackendPlatform,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { GreenLumaAdapter } from "./greenluma.ts";
import { LuaPluginAdapter } from "./luaPlugin.ts";
import { ManualExportAdapter } from "./manualExport.ts";
import { MillenniumAdapter } from "./millennium.ts";
import { SlsSteamAdapter } from "./slssteam.ts";
import { SlsSteamMoonAdapter } from "./slsteamMoon.ts";
import { type BackendAdapter, isPlatformSupportedOn } from "./types.ts";

export class BackendRegistry {
  private readonly adapters: BackendAdapter[];

  constructor() {
    this.adapters = [
      SlsSteamMoonAdapter,
      new SlsSteamAdapter(),
      MillenniumAdapter,
      LuaPluginAdapter,
      new GreenLumaAdapter(),
      new ManualExportAdapter(),
    ];
  }

  get(id: BackendId): BackendAdapter {
    return this.adapters.find((a) => a.id === id) ?? new ManualExportAdapter();
  }

  isSupportedOnCurrentOs(platform: BackendPlatform): boolean {
    return isPlatformSupportedOn(platform, process.platform);
  }

  supportedIds(): BackendId[] {
    return this.adapters
      .filter((a) => this.isSupportedOnCurrentOs(a.platform))
      .map((a) => a.id);
  }

  detectAll(env: SteamEnvironment, cfg: AppConfig): BackendStatus[] {
    return this.adapters
      .filter((a) => this.isSupportedOnCurrentOs(a.platform))
      .map((a) => a.detect(env, cfg));
  }

  recommend(env: SteamEnvironment, cfg: AppConfig): BackendId {
    const statuses = this.detectAll(env, cfg);
    const prefs: BackendId[] =
      process.platform === "linux"
        ? ["slsteam_moon", "millennium", "slssteam"]
        : process.platform === "win32"
          ? ["millennium", "lua_plugin", "greenluma"]
          : ["manual_export"];
    for (const pref of prefs) {
      if (statuses.some((s) => s.id === pref && s.ready)) return pref;
    }
    return prefs[0];
  }
}
