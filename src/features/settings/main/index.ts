import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { settingsPatchSchema } from "@shared/ipc/schemas.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import { isSteamEnvValid } from "@shared/steam/detect.ts";
import { isSteamRunning } from "@shared/steam/process.ts";
import type {
  AppConfig,
  BackendStatus,
  HealthIssue,
  HealthReport,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";
import type { SettingsRepo } from "./repo.ts";

export { SettingsRepo } from "./repo.ts";

export interface SettingsIpcDeps {
  settingsRepo: SettingsRepo;
  http: HttpClientPool;
  configRef: () => Readonly<AppConfig>;
  reloadConfig: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  redetectSteam: () => SteamEnvironment;
  activeBackend: () => {
    displayName: string;
    detect: (env: SteamEnvironment, config: AppConfig) => BackendStatus;
  };
  onThemeChange?: (darkTheme: boolean) => void;
}

export function registerSettingsIpc(deps: SettingsIpcDeps): void {
  const channels = IPC_CHANNELS.settings;

  ipcMain.handle(channels.get, () => deps.configRef());

  ipcMain.handle(channels.save, (_event, rawPatch: unknown) => {
    const previous = deps.configRef();
    deps.settingsRepo.saveSettingsPatch(settingsPatchSchema.parse(rawPatch));
    const updated = deps.reloadConfig();
    if (updated.proxy_url !== previous.proxy_url) deps.http.invalidate();
    if (updated.steam_path_override !== previous.steam_path_override) {
      deps.redetectSteam();
    }
    if (updated.dark_theme !== previous.dark_theme) {
      deps.onThemeChange?.(updated.dark_theme !== false);
    }
    return updated;
  });

  ipcMain.handle(channels.getHealthReport, async (): Promise<HealthReport> => {
    const env = deps.steamEnv();
    const config = deps.configRef() as AppConfig;
    const steamDetected = isSteamEnvValid(env);
    const backend = deps.activeBackend();
    const backendStatus = backend.detect(env, config);
    const enabledSourceCount = config.sources.filter(
      (source) => source.enabled,
    ).length;

    const issues: HealthIssue[] = [];
    if (!steamDetected) {
      issues.push({
        kind: "steam_not_found",
        target_page: "settings",
        detail: "Steam installation directory not detected",
      });
    }
    if (!backendStatus.ready) {
      issues.push({
        kind: "backend_not_ready",
        target_page: "backends",
        detail: backendStatus.summary,
      });
    }
    if (!enabledSourceCount) {
      issues.push({
        kind: "no_enabled_sources",
        target_page: "sources",
        detail: "No manifest source is currently enabled",
      });
    }

    return {
      steam_detected: steamDetected,
      steam_root: steamDetected ? env.root_dir : "",
      steam_running: await isSteamRunning(),
      active_backend_id: config.active_backend,
      active_backend_name: backend.displayName,
      active_backend_ready: backendStatus.ready,
      active_backend_reason: backendStatus.summary,
      enabled_source_count: enabledSourceCount,
      issues,
    };
  });
}
