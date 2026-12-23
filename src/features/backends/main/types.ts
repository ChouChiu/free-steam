import type { DepotManifest, ManifestBundle } from "@shared/main/manifest.ts";
import type {
  AppConfig,
  BackendId,
  BackendPlatform,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import backendCatalog from "./backendCatalog.json";
import { detectLocalVersion, upstreamRepoFor } from "./updates.ts";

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

export interface BackendDlcMergeResult {
  added_depots: number;
  manifests_written: number;
  message: string;
}

export interface InstalledGame {
  app_id: number;
  depot_count: number;
  manifest_count: number;
  dlc_ids: number[];
  manifest_summary: [number, string][];
}

export interface BackendAdapter {
  readonly id: BackendId;
  readonly displayName: string;
  readonly platform: BackendPlatform;
  detect(env: SteamEnvironment, config: AppConfig): BackendStatus;
  listInstalled(
    env: SteamEnvironment,
    config: AppConfig,
  ): Promise<InstalledGame[]>;
  install(
    env: SteamEnvironment,
    config: AppConfig,
    payload: InstallPayload,
  ): Promise<BackendInstallReport>;
  updateDlcs(
    env: SteamEnvironment,
    config: AppConfig,
    appId: number,
    dlcIds: number[],
  ): Promise<void>;
  mergeDlcs(
    env: SteamEnvironment,
    config: AppConfig,
    payload: InstallPayload,
    options?: { replaceDlcIds?: boolean },
  ): Promise<BackendDlcMergeResult>;
  uninstall(
    env: SteamEnvironment,
    config: AppConfig,
    appId: number,
  ): Promise<void>;
}

export const BACKEND_DISPLAY_NAMES: Record<BackendId, string> =
  backendCatalog.displayNames;

export function isPlatformSupportedOn(
  platform: BackendPlatform,
  osPlatform: NodeJS.Platform = process.platform,
): boolean {
  return (
    platform === "cross_platform" ||
    (platform === "linux" && osPlatform === "linux") ||
    (platform === "windows" && osPlatform === "win32")
  );
}

export function makeBackendStatus(
  id: BackendId,
  platform: BackendPlatform,
  env: SteamEnvironment,
  config: AppConfig,
  fields: Pick<
    BackendStatus,
    | "installed"
    | "ready"
    | "summary"
    | "details"
    | "install_hint"
    | "can_auto_install"
  >,
): BackendStatus {
  return {
    id,
    display_name: BACKEND_DISPLAY_NAMES[id],
    platform,
    ...fields,
    local_version: detectLocalVersion(id, env, config),
    upstream_repo: upstreamRepoFor(id),
  };
}
