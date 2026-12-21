import fs from "node:fs";
import path from "node:path";
import { isSteamEnvValid } from "@shared/steam/detect.ts";
import { createLuaBackend } from "./luaBackendFactory.ts";
import { BACKEND_DISPLAY_NAMES } from "./types.ts";
import { upstreamRepoFor } from "./updates/releaseChecker.ts";
import { detectLocalVersion } from "./updates/version.ts";

const PROXY_DLLS = [
  "OpenSteamTool.dll",
  "dwmapi.dll",
  "xinput1_4.dll",
  "hid.dll",
  "version.dll",
];

export const LuaPluginAdapter = createLuaBackend({
  id: "lua_plugin",
  displayName: BACKEND_DISPLAY_NAMES.lua_plugin,
  platform: "windows",
  manifestDirs: (env) => [env.config_depotcache_dir, env.depotcache_dir],
  detect(env, cfg) {
    const foundDlls = env.root_dir
      ? PROXY_DLLS.filter((n) => fs.existsSync(path.join(env.root_dir, n)))
      : [];
    const hasStplugin =
      Boolean(env.stplugin_dir) && fs.existsSync(env.stplugin_dir);
    const hasOstConfig =
      Boolean(env.root_dir) &&
      fs.existsSync(path.join(env.root_dir, "opensteamtool.toml"));

    const installed = foundDlls.length > 0 || hasStplugin || hasOstConfig;
    const ready =
      isSteamEnvValid(env) && (foundDlls.length > 0 || hasOstConfig);
    const parts: string[] = [];
    if (foundDlls.length > 0) parts.push(`DLL: ${foundDlls.join(", ")}`);
    if (hasOstConfig) parts.push("opensteamtool.toml ✓");
    if (hasStplugin) parts.push("stplug-in ✓");

    return {
      id: "lua_plugin",
      display_name: BACKEND_DISPLAY_NAMES.lua_plugin,
      platform: "windows",
      installed,
      ready,
      summary: ready
        ? "就绪"
        : installed
          ? "协议目录就绪（未见代理 DLL）"
          : "未安装",
      details:
        parts.length > 0
          ? parts.join(" · ")
          : "兼容 BetterSteamTools / SteamTools / LumaCore (stplug-in)",
      install_hint:
        "Windows 推荐安装 BetterSteamTools、SteamTools 或 LumaCore 到 Steam 根目录",
      local_version: detectLocalVersion("lua_plugin", env, cfg),
      upstream_repo: upstreamRepoFor("lua_plugin"),
      can_auto_install: false,
    };
  },
});
