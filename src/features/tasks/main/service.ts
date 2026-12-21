import crypto from "node:crypto";
import { AppDatabase } from "@shared/main/db.ts";
import { formatError } from "@shared/main/error.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import type {
  AppConfig,
  InstallReport,
  SteamEnvironment,
  TaskItem,
} from "@shared/types/index.ts";

export interface BackendInstallResultLike {
  app_id: number;
  files_written: number;
  message: string;
}

export interface InstallerDeps {
  fetchBundle: (
    cfg: AppConfig,
    appId: number,
    preferredSourceId: string | null,
    onProgress: (msg: string) => void,
  ) => Promise<ManifestBundle>;
  installToBackend: (
    env: SteamEnvironment,
    cfg: AppConfig,
    payload: Pick<ManifestBundle, "app_id" | "depots" | "dlc_ids" | "tokens">,
  ) => Promise<BackendInstallResultLike>;
  db: AppDatabase;
}

export async function installBundleToActiveBackend(
  bundle: ManifestBundle,
  selectedDlcIds: number[] | null,
  installToBackend: InstallerDeps["installToBackend"],
  env: SteamEnvironment,
  cfg: AppConfig,
  db: AppDatabase,
): Promise<InstallReport> {
  const sourceUsed = bundle.source_id;
  const depotSummary: Array<[number, string]> = [];
  for (const d of bundle.depots) {
    if (d.manifest_id) depotSummary.push([d.depot_id, d.manifest_id]);
  }

  // Zero-copy reuse of bundle depots and tokens; only override dlc_ids when explicitly selected
  const payload =
    selectedDlcIds !== null ? { ...bundle, dlc_ids: selectedDlcIds } : bundle;
  const report = await installToBackend(env, cfg, payload);

  try {
    db.upsertInstallRecord({
      app_id: report.app_id,
      backend_id: cfg.active_backend,
      source_id: sourceUsed,
      manifest_summary_json: JSON.stringify(depotSummary),
      installed_at: AppDatabase.nowTs(),
    });
  } catch (err) {
    console.warn(
      `[installer] Failed to record install for ${report.app_id}:`,
      err,
    );
  }

  return {
    app_id: report.app_id,
    backend_id: cfg.active_backend,
    files_written: report.files_written,
    message: report.message,
  };
}

export function newTask(
  appId: number,
  gameName: string,
  action: string,
  preferredSourceId: string | null,
  dlcIds: number[],
): TaskItem {
  return {
    id: crypto.randomUUID(),
    app_id: appId,
    game_name: gameName,
    action,
    stage: "queued",
    progress: 0.05,
    status: "pending",
    message: "",
    preferred_source_id: preferredSourceId,
    dlc_ids: [...dlcIds],
    source_used: null,
    depot_count: null,
    backend_id: null,
    created_at: AppDatabase.nowTs(),
    finished_at: null,
  };
}

function recordTaskHistory(db: AppDatabase, task: TaskItem): void {
  try {
    db.upsertTaskHistory({
      id: task.id,
      app_id: task.app_id,
      game_name: task.game_name,
      action: task.action,
      stage: task.stage,
      status: task.status,
      message: task.message,
      created_at: task.created_at,
      finished_at: task.finished_at,
    });
  } catch (err) {
    console.warn(`[installer] Failed to persist task ${task.id}:`, err);
  }
}

export async function runInstallTask(
  task: TaskItem,
  deps: InstallerDeps,
  env: SteamEnvironment,
  cfg: AppConfig,
  onProgress: (updated: TaskItem) => void,
): Promise<void> {
  task.status = "running";
  task.stage = "fetching_manifest";
  task.progress = 0.25;
  task.backend_id = cfg.active_backend;
  onProgress(task);

  let bundle: ManifestBundle;
  try {
    bundle = await deps.fetchBundle(
      cfg,
      task.app_id,
      task.preferred_source_id,
      (msg) => {
        task.message = msg;
        onProgress(task);
      },
    );
  } catch (err) {
    task.status = "failed";
    task.stage = "failed";
    task.message = formatError(err);
    task.finished_at = AppDatabase.nowTs();
    recordTaskHistory(deps.db, task);
    onProgress(task);
    throw err;
  }

  task.stage = "writing_backend";
  task.progress = 0.75;
  task.source_used = bundle.source_id;
  task.depot_count = bundle.depots.length;
  task.message = `${bundle.source_id} · ${bundle.depots.length} depots`;
  onProgress(task);

  const selectedDlcs = task.dlc_ids.length > 0 ? task.dlc_ids : null;

  try {
    const report = await installBundleToActiveBackend(
      bundle,
      selectedDlcs,
      deps.installToBackend,
      env,
      cfg,
      deps.db,
    );
    task.status = "succeeded";
    task.stage = "completed";
    task.progress = 1;
    task.finished_at = AppDatabase.nowTs();
    task.message = `[${report.app_id}] ${report.message} (${report.files_written} files)`;
    recordTaskHistory(deps.db, task);
    onProgress(task);
  } catch (err) {
    task.status = "failed";
    task.stage = "failed";
    task.finished_at = AppDatabase.nowTs();
    task.message = formatError(err);
    recordTaskHistory(deps.db, task);
    onProgress(task);
    throw err;
  }
}
