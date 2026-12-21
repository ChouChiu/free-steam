import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { isSteamEnvValid } from "@shared/steam/detect.ts";
import type { SteamEnvironment } from "@shared/types/index.ts";
import { createLuaBackend } from "./luaBackendFactory.ts";
import { BACKEND_DISPLAY_NAMES } from "./types.ts";
import { upstreamRepoFor } from "./updates/releaseChecker.ts";
import { detectLocalVersion } from "./updates/version.ts";

function findLuatoolsLuaDir(env: SteamEnvironment): string | null {
  const pluginsDir = env.millennium_plugins_dir;
  if (!pluginsDir || !fs.existsSync(pluginsDir)) return null;
  for (const entry of fs.readdirSync(pluginsDir, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const lower = entry.name.toLowerCase();
    if (lower.includes("luatools") || lower.includes("steamtools")) {
      return path.join(pluginsDir, entry.name, "lua");
    }
  }
  return null;
}

function hasMillenniumRuntime(env: SteamEnvironment): boolean {
  if (process.platform === "linux") {
    const home = process.env.HOME || os.homedir();
    return (
      (home
        ? fs.existsSync(path.join(home, ".local/share/millennium"))
        : false) || fs.existsSync("/usr/lib/millennium")
    );
  }
  if (process.platform === "win32" && env.root_dir) {
    return (
      fs.existsSync(path.join(env.root_dir, "millennium.dll")) ||
      fs.existsSync(path.join(env.root_dir, "python311.dll")) ||
      fs.existsSync(path.join(env.root_dir, "ext"))
    );
  }
  return false;
}

export const MillenniumAdapter = createLuaBackend({
  id: "millennium",
  displayName: BACKEND_DISPLAY_NAMES.millennium,
  platform: "cross_platform",
  manifestDirs: (env) => [env.config_depotcache_dir, env.depotcache_dir],
  extraLuaDir: findLuatoolsLuaDir,
  detect(env, cfg) {
    const hasRuntime = hasMillenniumRuntime(env);
    const hasPlugins = env.millennium_plugins_dir !== null;
    const luatoolsLua = findLuatoolsLuaDir(env);
    const installed = hasRuntime || hasPlugins;
    const ready = isSteamEnvValid(env) && (hasRuntime || hasPlugins);

    const parts: string[] = [];
    if (hasRuntime) parts.push("Millennium ✓");
    if (env.millennium_plugins_dir) {
      parts.push(`plugins: ${env.millennium_plugins_dir}`);
    }
    if (luatoolsLua) parts.push("LuaTools 插件 ✓");

    return {
      id: "millennium",
      display_name: BACKEND_DISPLAY_NAMES.millennium,
      platform: "cross_platform",
      installed,
      ready,
      summary: ready
        ? "就绪"
        : installed
          ? "需指定有效的 Steam 目录"
          : "未安装",
      details:
        parts.length === 0
          ? "未检测到 Millennium 插件目录 (Steam/ext/plugins)"
          : parts.join(" · "),
      install_hint:
        process.platform === "win32"
          ? "https://github.com/SteamClientHomebrew/Millennium/releases"
          : "curl -fsSL https://steambrew.app/install.sh | bash",
      local_version: detectLocalVersion("millennium", env, cfg),
      upstream_repo: upstreamRepoFor("millennium"),
      can_auto_install:
        process.platform === "linux" || process.platform === "win32",
    };
  },
});
