import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { AppError } from "@shared/main/error.ts";
import { writeFileAtomicAsync } from "@shared/main/fs.ts";
import { isSteamEnvValid, slssteamConfigRoot } from "@shared/steam/detect.ts";
import type {
  AppConfig,
  BackendId,
  BackendPlatform,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import backendCatalog from "./backendCatalog.json";
import { installVdfAndManifests } from "./helpers.ts";
import {
  BACKEND_DISPLAY_NAMES,
  type BackendAdapter,
  makeBackendStatus,
} from "./types.ts";
import {
  readYamlAdditionalApps,
  writeYamlAdditionalAppsContent,
} from "./yamlApps.ts";

export const GREENLUMA_MAX_APPIDS = 128;

async function readGreenLumaAppList(appListDir: string): Promise<Set<number>> {
  const appIds = new Set<number>();
  const names = appListDir
    ? await fsp.readdir(appListDir).catch(() => null)
    : null;
  if (!names) return appIds;

  await Promise.all(
    names
      .filter((name) => name.endsWith(".txt"))
      .map(async (name) => {
        const raw = (
          await fsp
            .readFile(path.join(appListDir, name), "utf8")
            .catch(() => "")
        ).trim();
        if (/^\d+$/.test(raw)) appIds.add(Number(raw));
      }),
  );
  return appIds;
}

export async function writeGreenLumaAppList(
  appListDir: string,
  appIds: Set<number>,
): Promise<void> {
  if (appIds.size > GREENLUMA_MAX_APPIDS) {
    throw AppError.backend(
      `GreenLuma AppList exceeds maximum of ${GREENLUMA_MAX_APPIDS} AppIDs (got ${appIds.size})`,
    );
  }
  await fsp.mkdir(appListDir, { recursive: true });
  const existing = await fsp.readdir(appListDir).catch(() => [] as string[]);
  await Promise.all(
    existing
      .filter((name) => name.endsWith(".txt"))
      .map((name) => fsp.unlink(path.join(appListDir, name)).catch(() => {})),
  );
  await Promise.all(
    [...appIds]
      .sort((a, b) => a - b)
      .map((appId, index) =>
        fsp.writeFile(path.join(appListDir, `${index}.txt`), String(appId)),
      ),
  );
}

async function writeYamlAdditionalApps(
  configPath: string,
  rawContent: string,
  appIds: Set<number>,
): Promise<void> {
  const parentDir = path.dirname(configPath);
  if (parentDir && parentDir !== ".") {
    await fsp.mkdir(parentDir, { recursive: true });
  }
  const backupPath = path.join(parentDir, "config.yaml.fs.bak");
  await fsp
    .access(configPath)
    .then(() =>
      fsp
        .access(backupPath)
        .catch(() =>
          fsp.copyFile(configPath, backupPath).catch(() => undefined),
        ),
    )
    .catch(() => undefined);

  await writeFileAtomicAsync(
    configPath,
    writeYamlAdditionalAppsContent(rawContent, appIds),
    { ensureDir: false },
  );
}

interface VdfBackendSpec<State> {
  id: BackendId;
  platform: BackendPlatform;
  requiresSteam?: boolean;
  detect: (env: SteamEnvironment, config: AppConfig) => BackendStatus;
  load: (
    env: SteamEnvironment,
    config: AppConfig,
  ) => Promise<{ appIds: Set<number>; state: State } | null>;
  save: (
    env: SteamEnvironment,
    config: AppConfig,
    appIds: Set<number>,
    state: State,
  ) => Promise<string>;
  validate?: (appIds: Set<number>) => void;
}

function createVdfBackend<State>(spec: VdfBackendSpec<State>): BackendAdapter {
  return {
    id: spec.id,
    displayName: BACKEND_DISPLAY_NAMES[spec.id],
    platform: spec.platform,
    detect: spec.detect,

    async listInstalled(env, config) {
      const loaded = await spec.load(env, config);
      if (!loaded) return [];
      return [...loaded.appIds]
        .sort((a, b) => a - b)
        .map((app_id) => ({
          app_id,
          depot_count: 0,
          manifest_count: 0,
          dlc_ids: [],
          manifest_summary: [],
        }));
    },

    async install(env, config, payload) {
      if (spec.requiresSteam && !isSteamEnvValid(env)) {
        throw AppError.steamNotFound();
      }
      const loaded = await spec.load(env, config);
      if (!loaded) throw AppError.backend("Backend config missing");
      loaded.appIds.add(payload.app_id);
      for (const dlcId of payload.dlc_ids) loaded.appIds.add(dlcId);
      spec.validate?.(loaded.appIds);
      const filesWritten = (await installVdfAndManifests(env, payload)) + 1;
      const message = await spec.save(env, config, loaded.appIds, loaded.state);
      return { app_id: payload.app_id, files_written: filesWritten, message };
    },

    async updateDlcs(env, config, appId, dlcIds) {
      const loaded = await spec.load(env, config);
      if (!loaded) return;
      loaded.appIds.add(appId);
      for (const dlcId of dlcIds) loaded.appIds.add(dlcId);
      await spec.save(env, config, loaded.appIds, loaded.state);
    },

    async mergeDlcs(env, config, payload) {
      if (spec.requiresSteam && !isSteamEnvValid(env)) {
        throw AppError.steamNotFound();
      }
      const loaded = await spec.load(env, config);
      if (!loaded) throw AppError.backend("Backend config missing");
      loaded.appIds.add(payload.app_id);
      for (const dlcId of payload.dlc_ids) loaded.appIds.add(dlcId);
      spec.validate?.(loaded.appIds);
      const manifestsWritten = payload.depots.filter(
        (depot) => depot.manifest_bytes !== null,
      ).length;
      if (payload.depots.length) {
        await installVdfAndManifests(env, payload);
      }
      const message = await spec.save(env, config, loaded.appIds, loaded.state);
      return {
        added_depots: payload.depots.length,
        manifests_written: manifestsWritten,
        message,
      };
    },

    async uninstall(env, config, appId) {
      const loaded = await spec.load(env, config);
      if (!loaded) return;
      loaded.appIds.delete(appId);
      await spec.save(env, config, loaded.appIds, loaded.state);
    },
  };
}

export const GreenLumaAdapter = createVdfBackend<string>({
  id: "greenluma",
  platform: "windows",
  detect(env, config) {
    const baseDir = config.greenluma_dir || env.root_dir;
    const appListDir = path.join(baseDir, "AppList");
    const hasAppList = Boolean(baseDir) && fs.existsSync(appListDir);
    const hasInjector =
      Boolean(baseDir) && fs.existsSync(path.join(baseDir, "DLLInjector.exe"));
    const count = hasAppList
      ? fs.readdirSync(appListDir).filter((file) => file.endsWith(".txt"))
          .length
      : 0;
    const ready = hasAppList && hasInjector;

    return makeBackendStatus("greenluma", "windows", env, config, {
      installed: hasAppList || hasInjector,
      ready,
      summary: ready
        ? `就绪 (${count}/${GREENLUMA_MAX_APPIDS})`
        : hasAppList
          ? `缺少 DLLInjector.exe (${count}/${GREENLUMA_MAX_APPIDS})`
          : "未配置",
      details: `目录: ${baseDir} · AppList ${hasAppList ? "✓" : "×"} · DLLInjector ${hasInjector ? "✓" : "×"}`,
      install_hint:
        "在设置中指定 GreenLuma 目录（包含 AppList 与 DLLInjector.exe）",
      can_auto_install: false,
    });
  },
  async load(env, config) {
    const appListDir = path.join(
      config.greenluma_dir || env.root_dir,
      "AppList",
    );
    return {
      appIds: await readGreenLumaAppList(appListDir),
      state: appListDir,
    };
  },
  validate(appIds) {
    if (appIds.size > GREENLUMA_MAX_APPIDS) {
      throw AppError.backend(
        `GreenLuma AppList 上限为 ${GREENLUMA_MAX_APPIDS} 个 AppID，添加后将达到 ${appIds.size} 个`,
      );
    }
  },
  async save(_env, _config, appIds, appListDir) {
    await writeGreenLumaAppList(appListDir, appIds);
    return `AppList updated (${appIds.size}/${GREENLUMA_MAX_APPIDS})`;
  },
});

export const SlsSteamAdapter = createVdfBackend<{
  configPath: string;
  rawContent: string;
}>({
  id: "slssteam",
  platform: "linux",
  requiresSteam: true,
  detect(env, config) {
    const hasConfig = env.slssteam_config_path !== null;
    const hasDir = env.slssteam_dir !== null;
    const ready = isSteamEnvValid(env) && hasConfig;
    return makeBackendStatus("slssteam", "linux", env, config, {
      installed: hasConfig || hasDir,
      ready,
      summary: ready
        ? "就绪"
        : hasConfig || hasDir
          ? "需配置 config.yaml"
          : "未安装",
      details: `config.yaml ${hasConfig ? "✓" : "×"} · SLSsteam ${hasDir ? "✓" : "×"} · Flatpak: ${env.is_flatpak ? "是" : "否"}`,
      install_hint: `https://github.com/${backendCatalog.upstreamRepos.slssteam}/releases`,
      can_auto_install: process.platform === "linux",
    });
  },
  async load(env) {
    let configPath = env.slssteam_config_path;
    if (!configPath) {
      const root = slssteamConfigRoot();
      if (!root) throw AppError.backend("XDG_CONFIG_HOME / HOME not set");
      configPath = path.join(root, "SLSsteam/config.yaml");
    }
    const rawContent = await fsp.readFile(configPath, "utf8").catch(() => "");
    return {
      appIds: readYamlAdditionalApps(rawContent),
      state: { configPath, rawContent },
    };
  },
  async save(_env, _config, appIds, { configPath, rawContent }) {
    await writeYamlAdditionalApps(configPath, rawContent, appIds);
    return `Updated AdditionalApps in ${configPath}`;
  },
});
