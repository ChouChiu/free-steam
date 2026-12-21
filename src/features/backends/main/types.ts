import type { DepotManifest, ManifestBundle } from "@shared/main/manifest.ts";
import type {
  AppConfig,
  BackendId,
  BackendPlatform,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";

export type DepotPayload = DepotManifest;
export type InstallPayload = Pick<
  ManifestBundle,
  "app_id" | "depots" | "dlc_ids" | "tokens"
>;

export interface BackendInstallReport {
  app_id: number;
  files_written: number;
  message: string;
}

export interface InstalledGame {
  app_id: number;
  depot_count: number;
  manifest_count: number;
  dlc_ids: number[];
  manifest_summary: Array<[number, string]>;
}

export interface BackendAdapter {
  readonly id: BackendId;
  readonly displayName: string;
  readonly platform: BackendPlatform;
  detect(env: SteamEnvironment, cfg: AppConfig): BackendStatus;
  listInstalled(
    env: SteamEnvironment,
    cfg: AppConfig,
  ): Promise<InstalledGame[]>;
  install(
    env: SteamEnvironment,
    cfg: AppConfig,
    payload: InstallPayload,
  ): Promise<BackendInstallReport>;
  updateDlcs(
    env: SteamEnvironment,
    cfg: AppConfig,
    appId: number,
    dlcIds: number[],
  ): Promise<void>;
  uninstall(
    env: SteamEnvironment,
    cfg: AppConfig,
    appId: number,
  ): Promise<void>;
}

export const BACKEND_DISPLAY_NAMES: Record<BackendId, string> = {
  slsteam_moon: "slsteam-moon (Lua + SteamStub)",
  slssteam: "SLSsteam (config.yaml + VDF)",
  lua_plugin: "LuaPlugin (BST / SteamTools / stplug-in)",
  millennium: "Millennium / LuaTools (ext/plugins + Lua)",
  greenluma: "GreenLuma (AppList + VDF)",
  manual_export: "Manual Export (Lua / Zip)",
};

export function isPlatformSupportedOn(
  platform: BackendPlatform,
  nodePlatform: string = process.platform,
): boolean {
  if (platform === "cross_platform") return true;
  if (platform === "linux") return nodePlatform === "linux";
  if (platform === "windows") return nodePlatform === "win32";
  return false;
}
