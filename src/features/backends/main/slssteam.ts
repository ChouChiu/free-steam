import fs from "node:fs";
import path from "node:path";
import { AppError } from "@shared/main/error.ts";
import { isSteamEnvValid, slssteamConfigRoot } from "@shared/steam/detect.ts";
import { writeDepotKeysAtomicAsync } from "@shared/steam/vdf.ts";
import type {
  AppConfig,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { writeManifestFiles } from "./helpers.ts";
import {
  readAdditionalApps,
  readSlsYamlDoc,
  writeAdditionalApps,
} from "./slsYaml.ts";
import {
  BACKEND_DISPLAY_NAMES,
  type BackendAdapter,
  type BackendInstallReport,
  type InstalledGame,
  type InstallPayload,
} from "./types.ts";
import { upstreamRepoFor } from "./updates/releaseChecker.ts";
import { detectLocalVersion } from "./updates/version.ts";

export { readAdditionalApps, readSlsYamlDoc, writeAdditionalApps };

export class SlsSteamAdapter implements BackendAdapter {
  readonly id = "slssteam" as const;
  readonly displayName = BACKEND_DISPLAY_NAMES.slssteam;
  readonly platform = "linux" as const;

  private configPath(env: SteamEnvironment): string {
    if (env.slssteam_config_path) return env.slssteam_config_path;
    const cfgRoot = slssteamConfigRoot();
    if (!cfgRoot) {
      throw AppError.backend("XDG_CONFIG_HOME / HOME not set");
    }
    return path.join(cfgRoot, "SLSsteam/config.yaml");
  }

  detect(env: SteamEnvironment, cfg: AppConfig): BackendStatus {
    const hasCfg = env.slssteam_config_path !== null;
    const hasDir = env.slssteam_dir !== null;
    const installed = hasCfg || hasDir;
    const ready = isSteamEnvValid(env) && hasCfg;

    return {
      id: this.id,
      display_name: this.displayName,
      platform: this.platform,
      installed,
      ready,
      summary: ready ? "就绪" : installed ? "需配置 config.yaml" : "未安装",
      details: `config.yaml ${hasCfg ? "✓" : "×"} · SLSsteam ${hasDir ? "✓" : "×"} · Flatpak: ${env.is_flatpak ? "是" : "否"}`,
      install_hint: "https://github.com/AceSLS/SLSsteam/releases",
      local_version: detectLocalVersion(this.id, env, cfg),
      upstream_repo: upstreamRepoFor(this.id),
      can_auto_install: process.platform === "linux",
    };
  }

  async listInstalled(env: SteamEnvironment): Promise<InstalledGame[]> {
    const yamlPath = this.configPath(env);
    if (!fs.existsSync(yamlPath)) return [];
    const doc = await readSlsYamlDoc(yamlPath);
    const apps = Array.from(readAdditionalApps(doc)).sort((a, b) => a - b);
    return apps.map((appId) => ({
      app_id: appId,
      depot_count: 0,
      manifest_count: 0,
      dlc_ids: [],
      manifest_summary: [],
    }));
  }

  async install(
    env: SteamEnvironment,
    _cfg: AppConfig,
    payload: InstallPayload,
  ): Promise<BackendInstallReport> {
    if (!isSteamEnvValid(env)) throw AppError.steamNotFound();
    let filesWritten = await writeManifestFiles(
      env.depotcache_dir,
      null,
      payload,
    );

    const keyUpdates: Array<[number, string]> = [];
    for (const depot of payload.depots) {
      if (depot.decryption_key) {
        keyUpdates.push([depot.depot_id, depot.decryption_key]);
      }
    }

    if (keyUpdates.length > 0) {
      await writeDepotKeysAtomicAsync(env.config_vdf_path, keyUpdates);
      filesWritten += 1;
    }

    const yamlPath = this.configPath(env);
    const doc = await readSlsYamlDoc(yamlPath);
    const apps = readAdditionalApps(doc);
    apps.add(payload.app_id);
    for (const dlc of payload.dlc_ids) {
      apps.add(dlc);
    }
    await writeAdditionalApps(yamlPath, doc, apps);
    filesWritten += 1;

    return {
      app_id: payload.app_id,
      files_written: filesWritten,
      message: `Updated AdditionalApps in ${yamlPath}`,
    };
  }

  async updateDlcs(
    env: SteamEnvironment,
    _cfg: AppConfig,
    appId: number,
    dlcIds: number[],
  ): Promise<void> {
    const yamlPath = this.configPath(env);
    const doc = await readSlsYamlDoc(yamlPath);
    const apps = readAdditionalApps(doc);
    apps.add(appId);
    for (const dlc of dlcIds) {
      apps.add(dlc);
    }
    await writeAdditionalApps(yamlPath, doc, apps);
  }

  async uninstall(
    env: SteamEnvironment,
    _cfg: AppConfig,
    appId: number,
  ): Promise<void> {
    const yamlPath = this.configPath(env);
    if (!fs.existsSync(yamlPath)) return;
    const doc = await readSlsYamlDoc(yamlPath);
    const apps = readAdditionalApps(doc);
    apps.delete(appId);
    await writeAdditionalApps(yamlPath, doc, apps);
  }
}
