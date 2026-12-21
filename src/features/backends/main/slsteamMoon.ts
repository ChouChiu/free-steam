import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { isSteamEnvValid, slssteamConfigRoot } from "@shared/steam/detect.ts";
import type { SteamEnvironment } from "@shared/types/index.ts";
import { createLuaBackend } from "./luaBackendFactory.ts";
import { BACKEND_DISPLAY_NAMES } from "./types.ts";
import { upstreamRepoFor } from "./updates/releaseChecker.ts";
import { detectLocalVersion } from "./updates/version.ts";

async function quarantineAppCache(appId: number): Promise<void> {
  const cfgRoot = slssteamConfigRoot();
  if (!cfgRoot) return;
  const cacheDir = path.join(cfgRoot, "SLSsteam/cache");
  if (!fs.existsSync(cacheDir)) return;

  const ts = Math.floor(Date.now() / 1000);
  const names = [
    `picsbuffer_${appId}.bin`,
    `picsbuffer_${appId}.yaml`,
    `synthetic_${appId}`,
    `ticket_${appId}.yaml`,
    `encryptedTicket_${appId}.yaml`,
  ];
  await Promise.all(
    names.map((name) =>
      fsp
        .rename(
          path.join(cacheDir, name),
          path.join(cacheDir, `${name}.forgotten.${ts}`),
        )
        .catch(() => {}),
    ),
  );
}

export const SlsSteamMoonAdapter = createLuaBackend({
  id: "slsteam_moon",
  displayName: BACKEND_DISPLAY_NAMES.slsteam_moon,
  platform: "linux",
  manifestDirs: (env) => [env.depotcache_dir, env.config_depotcache_dir],
  extraLuaDir: (env) =>
    env.lumen_dir ? path.join(env.lumen_dir, "lua") : null,
  onUninstall: quarantineAppCache,
  detect(env: SteamEnvironment, cfg) {
    const hasWrapper = env.slssteam_wrapper !== null;
    const hasSo = env.slssteam_so !== null;
    const hasLumen = env.lumen_dir !== null;
    const hasLuatoolsMoon = env.lumen_dir
      ? fs.existsSync(path.join(env.lumen_dir, "luatools"))
      : false;
    const hasCloudRedirect = env.cloudredirect_dir !== null;
    const hasStplugin =
      Boolean(env.stplugin_dir) && fs.existsSync(env.stplugin_dir);

    const installed = hasWrapper || hasSo || hasLumen;
    const ready = isSteamEnvValid(env) && (hasWrapper || hasSo);
    const parts: string[] = [];
    if (hasSo) parts.push("SLSsteam.so ✓");
    if (hasWrapper) parts.push("wrapper ✓");
    if (hasLumen) parts.push("Lumen ✓");
    if (hasLuatoolsMoon) parts.push("luatools-moon ✓");
    if (hasCloudRedirect) parts.push("CloudRedirect ✓");
    if (hasStplugin) parts.push("stplug-in ✓");

    return {
      id: "slsteam_moon",
      display_name: BACKEND_DISPLAY_NAMES.slsteam_moon,
      platform: "linux",
      installed,
      ready,
      summary: ready ? "就绪" : installed ? "部分就绪" : "未安装",
      details:
        parts.length === 0
          ? "未检测到 ~/.local/share/SLSsteam 或 Lumen"
          : parts.join(" · "),
      install_hint:
        "curl -fsSL https://raw.githubusercontent.com/swwayps/luatools-moon/main/install.sh | bash",
      local_version: detectLocalVersion("slsteam_moon", env, cfg),
      upstream_repo: upstreamRepoFor("slsteam_moon"),
      can_auto_install: process.platform === "linux",
    };
  },
});
