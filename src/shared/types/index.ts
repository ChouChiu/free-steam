export const LANGUAGES = ["zh-cn", "en-us"] as const;
export type Language = (typeof LANGUAGES)[number];

export type AppPage =
  "library" | "discover" | "tasks" | "sources" | "backends" | "settings";

export interface CachedDlc {
  app_id: number;
  name: string;
}

export interface StoreGameSummary {
  app_id: number;
  name: string;
  header_url: string;
}

export interface LibraryItem extends StoreGameSummary {
  short_description: string;
  release_date: string;
  depot_count: number;
  manifest_count: number;
  installed_dlc_ids: number[];
  known_dlcs: CachedDlc[];
  source_id: string;
}

export interface FeaturedGameItem extends StoreGameSummary {
  discount_percent: number;
  original_price: number | null;
  final_price: number | null;
  currency: string | null;
}

export interface FeaturedFeed {
  top_sellers: FeaturedGameItem[];
  new_releases: FeaturedGameItem[];
  specials: FeaturedGameItem[];
  coming_soon: FeaturedGameItem[];
}

export interface StoreGameDetail extends StoreGameSummary {
  short_description: string;
  release_date: string;
  dlcs: CachedDlc[];
}

export const BACKEND_IDS = [
  "slsteam_moon",
  "slssteam",
  "lua_plugin",
  "millennium",
  "greenluma",
  "manual_export",
] as const;
export type BackendId = (typeof BACKEND_IDS)[number];

export type BackendPlatform = "linux" | "windows" | "cross_platform";

export interface BackendStatus {
  id: BackendId;
  display_name: string;
  platform: BackendPlatform;
  installed: boolean;
  ready: boolean;
  summary: string;
  details: string;
  install_hint: string;
  local_version: string | null;
  upstream_repo: string | null;
  can_auto_install: boolean;
}

export interface BackendUpdateInfo {
  backend_id: BackendId;
  local_version: string | null;
  latest_version: string | null;
  has_update: boolean;
  release_url: string | null;
  download_url: string | null;
  asset_name: string | null;
  published_at: string | null;
  release_notes: string | null;
  can_auto_install: boolean;
  error: string | null;
}

export interface BackendInstallResult {
  backend_id: BackendId;
  version: string | null;
  message: string;
  output: string;
}

export interface SteamEnvironment {
  root_dir: string;
  depotcache_dir: string;
  config_depotcache_dir: string;
  config_vdf_path: string;
  stplugin_dir: string;
  is_flatpak: boolean;
  slssteam_dir: string | null;
  slssteam_wrapper: string | null;
  slssteam_so: string | null;
  slssteam_config_path: string | null;
  lumen_dir: string | null;
  cloudredirect_dir: string | null;
  millennium_plugins_dir: string | null;
}

export type TaskStatus = "pending" | "running" | "succeeded" | "failed";
export type TaskStage =
  "queued" | "fetching_manifest" | "writing_backend" | "completed" | "failed";

export interface TaskItem {
  id: string;
  app_id: number;
  game_name: string;
  action: string;
  stage: TaskStage;
  progress: number;
  status: TaskStatus;
  message: string;
  preferred_source_id: string | null;
  dlc_ids: number[];
  source_used: string | null;
  depot_count: number | null;
  backend_id: BackendId | null;
  created_at: number;
  finished_at: number | null;
}

export interface BatchInstallInput {
  app_id: number;
  game_name: string;
  preferred_source_id?: string | null;
  dlc_ids?: number[];
}

export interface InstallReport {
  app_id: number;
  backend_id: string;
  files_written: number;
  message: string;
}

export interface DlcCompletionResult {
  app_id: number;
  dlc_count: number;
  added_depots: number;
  manifests_written: number;
  message: string;
}

export interface PackagePreview {
  app_id: number;
  file_kind: string;
  source_path: string;
  depot_count: number;
  manifest_count: number;
  dlc_ids: number[];
  token_count: number;
  has_decryption_keys: boolean;
}

export interface BatchExportItemResult {
  app_id: number;
  ok: boolean;
  files_written: number;
  output_path: string;
  error: string | null;
}

export const SOURCE_KINDS = ["git_hub_repo", "http_api"] as const;
export type SourceKind = (typeof SOURCE_KINDS)[number];

export const SOURCE_ADAPTERS = [
  "auto",
  "bundle",
  "bundle_archive",
  "hydrator",
  "key_db",
  "key_lua",
  "depot_index",
  "steam_cdn",
] as const;
export type SourceAdapter = (typeof SOURCE_ADAPTERS)[number];

export interface SourceConfig {
  id: string;
  name: string;
  kind: SourceKind;
  enabled: boolean;
  priority: number;
  repo_or_url: string;
  api_key: string | null;
  branch_template: string | null;
  headers: Record<string, string>;
  adapter: SourceAdapter;
  index_url: string | null;
}

export interface SourceHealth {
  source_id: string;
  ewma_ms: number;
  success_count: number;
  fail_count: number;
  consecutive_fails: number;
  circuit_open_until: number;
  last_checked_at: number;
}

export interface ProbeResult {
  source_id: string;
  ok: boolean;
  latency_ms: number;
  message: string;
}

export type SettingsStrKey =
  | "steam_path_override"
  | "greenluma_dir"
  | "export_dir"
  | "proxy_url"
  | "github_mirror"
  | "github_token";

export interface AppConfig {
  active_backend: BackendId;
  steam_path_override: string | null;
  greenluma_dir: string | null;
  export_dir: string | null;
  proxy_url: string | null;
  github_mirror: string | null;
  github_token: string | null;
  language: Language;
  dark_theme: boolean;
  sources: SourceConfig[];
}

export interface SettingsPatch {
  steam_path_override: string;
  greenluma_dir: string;
  export_dir: string;
  proxy_url: string;
  github_mirror: string;
  github_token: string;
  dark_theme: boolean;
  language: Language;
}

export type HealthIssueKind =
  "steam_not_found" | "backend_not_ready" | "no_enabled_sources";

export interface HealthIssue {
  kind: HealthIssueKind;
  target_page: "settings" | "backends" | "sources";
  detail: string;
}

export interface HealthReport {
  steam_detected: boolean;
  steam_root: string;
  steam_running: boolean;
  active_backend_id: BackendId;
  active_backend_name: string;
  active_backend_ready: boolean;
  active_backend_reason: string;
  enabled_source_count: number;
  issues: HealthIssue[];
}

export type AppUpdateStatus =
  | "idle"
  | "checking"
  | "up_to_date"
  | "available"
  | "downloading"
  | "downloaded"
  | "error";

export type AppUpdateMode = "incremental" | "full";

export type AppUpdateFallbackReason =
  | "electron_mismatch"
  | "no_incremental_asset"
  | "readonly_install"
  | "appimage_readonly"
  | "dev_mode";

export interface AppUpdateState {
  status: AppUpdateStatus;
  current_version: string;
  latest_version: string | null;
  mode: AppUpdateMode | null;
  fallback_reason: AppUpdateFallbackReason | null;
  download_bytes: number;
  total_bytes: number | null;
  progress: number;
  release_url: string | null;
  checked_at: number | null;
  error: string | null;
}
