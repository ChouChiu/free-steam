import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type {
  AppConfig,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import {
  buildLuaFromPayload,
  listLuaGamesInDir,
  removeFileIfExists,
  updateLuaDlcsFile,
  writeManifestFiles,
} from "./helpers.ts";
import {
  BACKEND_DISPLAY_NAMES,
  type BackendAdapter,
  type BackendInstallReport,
  type InstalledGame,
  type InstallPayload,
} from "./types.ts";
import { upstreamRepoFor } from "./updates/releaseChecker.ts";
import { detectLocalVersion } from "./updates/version.ts";

export class ManualExportAdapter implements BackendAdapter {
  readonly id = "manual_export" as const;
  readonly displayName = BACKEND_DISPLAY_NAMES.manual_export;
  readonly platform = "cross_platform" as const;

  private exportRoot(cfg: AppConfig): string {
    return cfg.export_dir || "exports";
  }

  detect(env: SteamEnvironment, cfg: AppConfig): BackendStatus {
    const root = this.exportRoot(cfg);
    return {
      id: this.id,
      display_name: this.displayName,
      platform: this.platform,
      installed: true,
      ready: true,
      summary: "随时可用",
      details: `导出目录: ${root}`,
      install_hint: "可在设置中修改默认导出目录",
      local_version: detectLocalVersion(this.id, env, cfg),
      upstream_repo: upstreamRepoFor(this.id),
      can_auto_install: false,
    };
  }

  async listInstalled(
    _env: SteamEnvironment,
    cfg: AppConfig,
  ): Promise<InstalledGame[]> {
    return listLuaGamesInDir(this.exportRoot(cfg));
  }

  async install(
    _env: SteamEnvironment,
    cfg: AppConfig,
    payload: InstallPayload,
  ): Promise<BackendInstallReport> {
    const root = this.exportRoot(cfg);
    const depotcache = path.join(root, "depotcache");
    let filesWritten = await writeManifestFiles(depotcache, null, payload);

    const luaPath = path.join(root, `${payload.app_id}.lua`);
    await fsp.writeFile(luaPath, buildLuaFromPayload(payload), "utf8");
    filesWritten += 1;

    return {
      app_id: payload.app_id,
      files_written: filesWritten,
      message: `Exported to ${luaPath}`,
    };
  }

  async updateDlcs(
    _env: SteamEnvironment,
    cfg: AppConfig,
    appId: number,
    dlcIds: number[],
  ): Promise<void> {
    const luaPath = path.join(this.exportRoot(cfg), `${appId}.lua`);
    if (!fs.existsSync(luaPath)) return;
    await updateLuaDlcsFile(luaPath, appId, dlcIds);
  }

  async uninstall(
    _env: SteamEnvironment,
    cfg: AppConfig,
    appId: number,
  ): Promise<void> {
    await removeFileIfExists(path.join(this.exportRoot(cfg), `${appId}.lua`));
  }
}
