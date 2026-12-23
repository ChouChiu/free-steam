import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AppError } from "@shared/main/error.ts";
import { isSteamEnvValid, slssteamConfigRoot } from "@shared/steam/detect.ts";
import type {
  AppConfig,
  BackendId,
  BackendPlatform,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import backendCatalog from "./backendCatalog.json";
import {
  buildLuaFromPayload,
  listLuaGamesInDir,
  mergeLuaDlcsFile,
  updateLuaDlcsFile,
  writeManifestFiles,
} from "./helpers.ts";
import {
  BACKEND_DISPLAY_NAMES,
  type BackendAdapter,
  makeBackendStatus,
} from "./types.ts";

interface LuaBackendSpec {
  id: BackendId;
  platform: BackendPlatform;
  detect: (env: SteamEnvironment, config: AppConfig) => BackendStatus;
  manifestDirs: (
    env: SteamEnvironment,
    config: AppConfig,
  ) => [string, string | null];
  luaDir?: (env: SteamEnvironment, config: AppConfig) => string;
  mirrorLuaDir?: (env: SteamEnvironment) => string | null;
  requiresSteam?: boolean;
  skipMissingOnDlcUpdate?: boolean;
  installVerb?: string;
  onUninstall?: (appId: number) => Promise<void>;
}

function createLuaBackend(spec: LuaBackendSpec): BackendAdapter {
  const resolveLuaDir = (env: SteamEnvironment, config: AppConfig) =>
    spec.luaDir ? spec.luaDir(env, config) : env.stplugin_dir;

  return {
    id: spec.id,
    displayName: BACKEND_DISPLAY_NAMES[spec.id],
    platform: spec.platform,
    detect: spec.detect,
    listInstalled: (env, config) =>
      listLuaGamesInDir(resolveLuaDir(env, config)),

    async install(env, config, payload) {
      if (spec.requiresSteam !== false && !isSteamEnvValid(env)) {
        throw AppError.steamNotFound();
      }
      const primaryLuaDir = resolveLuaDir(env, config);
      const primaryLuaPath = path.join(primaryLuaDir, `${payload.app_id}.lua`);
      const luaText = buildLuaFromPayload(payload);
      const [primaryManifestDir, secondaryManifestDir] = spec.manifestDirs(
        env,
        config,
      );
      const mirrorLuaDir = spec.mirrorLuaDir?.(env) ?? null;

      const writes: Promise<unknown>[] = [
        writeManifestFiles(primaryManifestDir, secondaryManifestDir, payload),
        fsp
          .mkdir(primaryLuaDir, { recursive: true })
          .then(() => fsp.writeFile(primaryLuaPath, luaText, "utf8")),
      ];
      if (mirrorLuaDir) {
        writes.push(
          fsp
            .mkdir(mirrorLuaDir, { recursive: true })
            .then(() =>
              fsp.writeFile(
                path.join(mirrorLuaDir, `${payload.app_id}.lua`),
                luaText,
                "utf8",
              ),
            )
            .catch(() => {}),
        );
      }

      const [manifestsWritten] = (await Promise.all(writes)) as [number];
      return {
        app_id: payload.app_id,
        files_written: manifestsWritten + 1,
        message: `${spec.installVerb ?? "Written"} to ${primaryLuaPath}`,
      };
    },

    async updateDlcs(env, config, appId, dlcIds) {
      const luaPath = path.join(resolveLuaDir(env, config), `${appId}.lua`);
      if (spec.skipMissingOnDlcUpdate && !fs.existsSync(luaPath)) return;
      const updatedLua = await updateLuaDlcsFile(luaPath, appId, dlcIds);
      const mirrorLuaDir = spec.mirrorLuaDir?.(env) ?? null;
      if (mirrorLuaDir && fs.existsSync(mirrorLuaDir)) {
        await fsp
          .writeFile(
            path.join(mirrorLuaDir, `${appId}.lua`),
            updatedLua,
            "utf8",
          )
          .catch(() => {});
      }
    },

    async mergeDlcs(env, config, payload, options) {
      if (spec.requiresSteam !== false && !isSteamEnvValid(env)) {
        throw AppError.steamNotFound();
      }
      const primaryLuaDir = resolveLuaDir(env, config);
      const primaryLuaPath = path.join(primaryLuaDir, `${payload.app_id}.lua`);
      const [primaryManifestDir, secondaryManifestDir] = spec.manifestDirs(
        env,
        config,
      );
      const mirrorLuaDir = spec.mirrorLuaDir?.(env) ?? null;

      const [manifestsWritten, merged] = await Promise.all([
        writeManifestFiles(primaryManifestDir, secondaryManifestDir, payload),
        mergeLuaDlcsFile(
          primaryLuaPath,
          payload,
          options?.replaceDlcIds ?? false,
        ),
      ]);

      if (mirrorLuaDir) {
        await fsp
          .mkdir(mirrorLuaDir, { recursive: true })
          .then(() =>
            fsp.writeFile(
              path.join(mirrorLuaDir, `${payload.app_id}.lua`),
              merged.luaText,
              "utf8",
            ),
          )
          .catch(() => {});
      }

      return {
        added_depots: merged.addedDepots,
        manifests_written: manifestsWritten,
        message: `${spec.installVerb ?? "Merged"} DLCs into ${primaryLuaPath}`,
      };
    },

    async uninstall(env, config, appId) {
      const luaPath = path.join(resolveLuaDir(env, config), `${appId}.lua`);
      await fsp.unlink(luaPath).catch(() => {});
      const mirrorLuaDir = spec.mirrorLuaDir?.(env) ?? null;
      if (mirrorLuaDir) {
        await fsp
          .unlink(path.join(mirrorLuaDir, `${appId}.lua`))
          .catch(() => {});
      }
      await spec.onUninstall?.(appId);
    },
  };
}

async function quarantineSlsSteamCache(appId: number): Promise<void> {
  const configRoot = slssteamConfigRoot();
  if (!configRoot) return;
  const cacheDir = path.join(configRoot, "SLSsteam/cache");
  if (!fs.existsSync(cacheDir)) return;

  const timestamp = Math.floor(Date.now() / 1000);
  const cacheFiles = [
    `picsbuffer_${appId}.bin`,
    `picsbuffer_${appId}.yaml`,
    `synthetic_${appId}`,
    `ticket_${appId}.yaml`,
    `encryptedTicket_${appId}.yaml`,
  ];
  await Promise.all(
    cacheFiles.map((filename) =>
      fsp
        .rename(
          path.join(cacheDir, filename),
          path.join(cacheDir, `${filename}.forgotten.${timestamp}`),
        )
        .catch(() => {}),
    ),
  );
}

function findLuaToolsPluginDir(env: SteamEnvironment): string | null {
  const pluginsDir = env.millennium_plugins_dir;
  if (!pluginsDir || !fs.existsSync(pluginsDir)) return null;
  for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    const lower = entry.name.toLowerCase();
    if (
      entry.isDirectory() &&
      (lower.includes("luatools") || lower.includes("steamtools"))
    ) {
      return path.join(pluginsDir, entry.name, "lua");
    }
  }
  return null;
}

const WINDOWS_PROXY_DLLS: readonly string[] = backendCatalog.windowsProxyDlls;

export const SlsSteamMoonAdapter = createLuaBackend({
  id: "slsteam_moon",
  platform: "linux",
  manifestDirs: (env) => [env.depotcache_dir, env.config_depotcache_dir],
  mirrorLuaDir: (env) =>
    env.lumen_dir ? path.join(env.lumen_dir, "lua") : null,
  onUninstall: quarantineSlsSteamCache,
  detect(env, config) {
    const hasSo = env.slssteam_so !== null;
    const hasWrapper = env.slssteam_wrapper !== null;
    const hasLumen = env.lumen_dir !== null;
    const installed = hasWrapper || hasSo || hasLumen;
    const ready = isSteamEnvValid(env) && (hasWrapper || hasSo);
    const parts = [
      hasSo && "SLSsteam.so ✓",
      hasWrapper && "wrapper ✓",
      hasLumen && "Lumen ✓",
      env.lumen_dir &&
        fs.existsSync(path.join(env.lumen_dir, "luatools")) &&
        "luatools-moon ✓",
      env.cloudredirect_dir && "CloudRedirect ✓",
      env.stplugin_dir && fs.existsSync(env.stplugin_dir) && "stplug-in ✓",
    ].filter(Boolean);

    return makeBackendStatus("slsteam_moon", "linux", env, config, {
      installed,
      ready,
      summary: ready ? "就绪" : installed ? "部分就绪" : "未安装",
      details: parts.length
        ? parts.join(" · ")
        : "未检测到 ~/.local/share/SLSsteam 或 Lumen",
      install_hint: `curl -fsSL ${backendCatalog.installScripts.slsteam_moon} | bash`,
      can_auto_install: process.platform === "linux",
    });
  },
});

export const LuaPluginAdapter = createLuaBackend({
  id: "lua_plugin",
  platform: "windows",
  manifestDirs: (env) => [env.config_depotcache_dir, env.depotcache_dir],
  detect(env, config) {
    const foundDlls = env.root_dir
      ? WINDOWS_PROXY_DLLS.filter((dll) =>
          fs.existsSync(path.join(env.root_dir, dll)),
        )
      : [];
    const hasStPlugin = Boolean(
      env.stplugin_dir && fs.existsSync(env.stplugin_dir),
    );
    const hasOpenSteamTool = Boolean(
      env.root_dir &&
        fs.existsSync(path.join(env.root_dir, "opensteamtool.toml")),
    );
    const installed = foundDlls.length > 0 || hasStPlugin || hasOpenSteamTool;
    const ready =
      isSteamEnvValid(env) && (foundDlls.length > 0 || hasOpenSteamTool);
    const parts = [
      foundDlls.length > 0 && `DLL: ${foundDlls.join(", ")}`,
      hasOpenSteamTool && "opensteamtool.toml ✓",
      hasStPlugin && "stplug-in ✓",
    ].filter(Boolean);

    return makeBackendStatus("lua_plugin", "windows", env, config, {
      installed,
      ready,
      summary: ready
        ? "就绪"
        : installed
          ? "协议目录就绪（未见代理 DLL）"
          : "未安装",
      details: parts.length
        ? parts.join(" · ")
        : "兼容 BetterSteamTools / SteamTools / LumaCore (stplug-in)",
      install_hint:
        "Windows 推荐安装 BetterSteamTools、SteamTools 或 LumaCore 到 Steam 根目录",
      can_auto_install: false,
    });
  },
});

export const MillenniumAdapter = createLuaBackend({
  id: "millennium",
  platform: "cross_platform",
  manifestDirs: (env) => [env.config_depotcache_dir, env.depotcache_dir],
  mirrorLuaDir: findLuaToolsPluginDir,
  detect(env, config) {
    const homeDir = process.env.HOME || os.homedir();
    const hasRuntime =
      process.platform === "linux"
        ? Boolean(
            (homeDir &&
              fs.existsSync(path.join(homeDir, ".local/share/millennium"))) ||
              fs.existsSync("/usr/lib/millennium"),
          )
        : process.platform === "win32" && env.root_dir
          ? ["millennium.dll", "python311.dll", "ext"].some((entry) =>
              fs.existsSync(path.join(env.root_dir, entry)),
            )
          : false;
    const installed = hasRuntime || env.millennium_plugins_dir !== null;
    const ready = isSteamEnvValid(env) && installed;
    const parts = [
      hasRuntime && "Millennium ✓",
      env.millennium_plugins_dir && `plugins: ${env.millennium_plugins_dir}`,
      findLuaToolsPluginDir(env) && "LuaTools 插件 ✓",
    ].filter(Boolean);

    return makeBackendStatus("millennium", "cross_platform", env, config, {
      installed,
      ready,
      summary: ready
        ? "就绪"
        : installed
          ? "需指定有效的 Steam 目录"
          : "未安装",
      details: parts.length
        ? parts.join(" · ")
        : "未检测到 Millennium 插件目录 (Steam/ext/plugins)",
      install_hint:
        process.platform === "win32"
          ? `https://github.com/${backendCatalog.upstreamRepos.millennium}/releases`
          : `curl -fsSL ${backendCatalog.installScripts.millennium_linux} | bash`,
      can_auto_install:
        process.platform === "linux" || process.platform === "win32",
    });
  },
});

export const ManualExportAdapter = createLuaBackend({
  id: "manual_export",
  platform: "cross_platform",
  requiresSteam: false,
  skipMissingOnDlcUpdate: true,
  installVerb: "Exported",
  luaDir: (_env, config) => config.export_dir || "exports",
  manifestDirs: (_env, config) => [
    path.join(config.export_dir || "exports", "depotcache"),
    null,
  ],
  detect: (env, config) =>
    makeBackendStatus("manual_export", "cross_platform", env, config, {
      installed: true,
      ready: true,
      summary: "随时可用",
      details: `导出目录: ${config.export_dir || "exports"}`,
      install_hint: "可在设置中修改默认导出目录",
      can_auto_install: false,
    }),
});
