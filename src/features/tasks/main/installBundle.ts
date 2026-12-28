import type { ManifestBundle } from "@shared/main/manifest.ts";
import { SqliteConnection } from "@shared/main/sqlite.ts";
import type {
  AppConfig,
  InstallReport,
  SteamEnvironment,
} from "@shared/types/index.ts";

export type InstallToBackendFn = (
  env: SteamEnvironment,
  config: AppConfig,
  payload: Pick<ManifestBundle, "app_id" | "depots" | "dlc_ids" | "tokens">,
) => Promise<{ app_id: number; files_written: number; message: string }>;

export type RecordInstallFn = (record: {
  app_id: number;
  backend_id: string;
  source_id: string;
  manifest_summary_json: string;
  installed_at: number;
}) => void;

export async function installBundleToActiveBackend(
  bundle: ManifestBundle,
  overrideDlcIds: number[] | null,
  installToBackend: InstallToBackendFn,
  env: SteamEnvironment,
  config: AppConfig,
  recordInstall: RecordInstallFn,
): Promise<InstallReport> {
  const payload =
    overrideDlcIds !== null ? { ...bundle, dlc_ids: overrideDlcIds } : bundle;
  const report = await installToBackend(env, config, payload);
  try {
    recordInstall({
      app_id: report.app_id,
      backend_id: config.active_backend,
      source_id: bundle.source_id,
      manifest_summary_json: JSON.stringify(
        bundle.depots
          .filter((depot) => depot.manifest_id)
          .map((depot) => [depot.depot_id, depot.manifest_id]),
      ),
      installed_at: SqliteConnection.nowTs(),
    });
  } catch (error) {
    console.warn(
      `[installer] Failed to record install for ${report.app_id}:`,
      error,
    );
  }
  return {
    app_id: report.app_id,
    backend_id: config.active_backend,
    files_written: report.files_written,
    message: report.message,
  };
}
