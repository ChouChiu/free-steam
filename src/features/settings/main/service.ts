import { isSteamEnvValid } from "@shared/steam/detect.ts";
import { isSteamRunning } from "@shared/steam/process.ts";
import type {
  AppConfig,
  BackendId,
  BackendStatus,
  HealthIssue,
  HealthReport,
  SteamEnvironment,
} from "@shared/types/index.ts";

export interface BackendHealthLookup {
  displayName: (id: BackendId) => string;
  detect: (env: SteamEnvironment, cfg: AppConfig) => BackendStatus;
}

export async function buildHealthReport(
  env: SteamEnvironment,
  cfg: Readonly<AppConfig>,
  backendLookup: BackendHealthLookup,
): Promise<HealthReport> {
  const steamDetected = isSteamEnvValid(env);
  const status = backendLookup.detect(env, cfg as AppConfig);
  const enabledSourceCount = cfg.sources.filter((s) => s.enabled).length;

  const issues: HealthIssue[] = [];
  if (!steamDetected) {
    issues.push({
      kind: "steam_not_found",
      target_page: "settings",
      detail: "Steam installation directory not detected",
    });
  }
  if (!status.ready) {
    issues.push({
      kind: "backend_not_ready",
      target_page: "backends",
      detail: status.summary,
    });
  }
  if (enabledSourceCount === 0) {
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
    active_backend_id: cfg.active_backend,
    active_backend_name: backendLookup.displayName(cfg.active_backend),
    active_backend_ready: status.ready,
    active_backend_reason: status.summary,
    enabled_source_count: enabledSourceCount,
    issues,
  };
}
