import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SteamEnvironment } from "../types/index.ts";
import steamPaths from "./steamPaths.json";

const getHomeDir = () => process.env.HOME || os.homedir() || "";

function existingPath(...segments: string[]): string | null {
  const target = path.join(...segments);
  return fs.existsSync(target) ? target : null;
}

export function slssteamConfigRoot(): string | null {
  const xdgConfig = process.env.XDG_CONFIG_HOME?.trim();
  if (xdgConfig) return xdgConfig;
  const homeDir = getHomeDir();
  return homeDir ? path.join(homeDir, ".config") : null;
}

export function createSteamEnvironment(
  rootDir: string,
  isFlatpak: boolean,
): SteamEnvironment {
  const normalizedRoot = path.normalize(rootDir);
  const isLinux = process.platform === "linux";
  const homeDir = isLinux ? getHomeDir() : "";
  const configRoot = isLinux ? slssteamConfigRoot() : null;
  const slssteamDir = homeDir
    ? existingPath(homeDir, ".local/share/SLSsteam")
    : null;

  return {
    root_dir: normalizedRoot,
    is_flatpak: isFlatpak,
    depotcache_dir: path.join(normalizedRoot, "depotcache"),
    config_depotcache_dir: path.join(normalizedRoot, "config/depotcache"),
    config_vdf_path: path.join(normalizedRoot, "config/config.vdf"),
    stplugin_dir: path.join(normalizedRoot, "config/stplug-in"),
    slssteam_dir: slssteamDir,
    slssteam_wrapper: slssteamDir
      ? existingPath(slssteamDir, "path/steam")
      : null,
    slssteam_so: slssteamDir ? existingPath(slssteamDir, "SLSsteam.so") : null,
    slssteam_config_path: configRoot
      ? existingPath(configRoot, "SLSsteam/config.yaml")
      : null,
    lumen_dir: homeDir ? existingPath(homeDir, ".local/share/Lumen") : null,
    cloudredirect_dir: homeDir
      ? existingPath(homeDir, ".local/share/CloudRedirect")
      : null,
    millennium_plugins_dir:
      existingPath(normalizedRoot, "ext/plugins") ??
      existingPath(normalizedRoot, "plugins"),
  };
}

export const isSteamEnvValid = (env: SteamEnvironment) =>
  Boolean(env.root_dir) && fs.existsSync(env.root_dir);

function readWindowsRegistryValue(
  registryKey: string,
  valueName: string,
): string | null {
  try {
    const stdout = execFileSync(
      "reg",
      ["query", registryKey, "/v", valueName],
      {
        encoding: "utf8",
        stdio: ["ignore", "pipe", "ignore"],
        windowsHide: true,
      },
    );
    return (
      stdout
        .match(new RegExp(`${valueName}\\s+REG_\\w+\\s+(.+)`, "i"))?.[1]
        ?.trim() || null
    );
  } catch {
    return null;
  }
}

export function detectSteamEnvironment(
  overridePath?: string | null,
): SteamEnvironment | null {
  const trimmedOverride = overridePath?.trim();
  if (trimmedOverride && fs.existsSync(trimmedOverride)) {
    return createSteamEnvironment(
      trimmedOverride,
      trimmedOverride.includes("com.valvesoftware.Steam"),
    );
  }

  const homeDir = getHomeDir();
  if (process.platform === "linux" && homeDir) {
    for (const candidate of steamPaths.linuxCandidates) {
      const found = existingPath(homeDir, candidate.relativePath);
      if (found) return createSteamEnvironment(found, candidate.isFlatpak);
    }
  } else if (process.platform === "win32") {
    for (const { key, valueName } of steamPaths.windowsRegistryKeys) {
      const candidate = readWindowsRegistryValue(key, valueName);
      if (candidate && fs.existsSync(candidate)) {
        return createSteamEnvironment(candidate, false);
      }
    }
    for (const candidate of steamPaths.windowsFallbackPaths) {
      if (fs.existsSync(candidate)) {
        return createSteamEnvironment(candidate, false);
      }
    }
  } else if (process.platform === "darwin" && homeDir) {
    for (const relativePath of steamPaths.darwinCandidates) {
      const found = existingPath(homeDir, relativePath);
      if (found) return createSteamEnvironment(found, false);
    }
  }

  return null;
}
