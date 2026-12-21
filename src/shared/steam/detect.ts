import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SteamEnvironment } from "../types/index.ts";

export function slssteamConfigRoot(): string | null {
  const xdg = process.env.XDG_CONFIG_HOME?.trim();
  if (xdg) return xdg;
  const home = process.env.HOME || os.homedir();
  return home ? path.join(home, ".config") : null;
}

function existingPath(p: string | null | undefined): string | null {
  return p && fs.existsSync(p) ? p : null;
}

export function createSteamEnvironment(
  rootDir: string,
  isFlatpak: boolean,
): SteamEnvironment {
  const home = process.env.HOME || os.homedir() || null;
  const configRoot = slssteamConfigRoot();

  const slssteamDir = home
    ? existingPath(path.join(home, ".local/share/SLSsteam"))
    : null;
  const slssteamWrapper = slssteamDir
    ? existingPath(path.join(slssteamDir, "path/steam"))
    : null;
  const slssteamSo = slssteamDir
    ? existingPath(path.join(slssteamDir, "SLSsteam.so"))
    : null;
  const slssteamConfigPath = configRoot
    ? existingPath(path.join(configRoot, "SLSsteam/config.yaml"))
    : null;
  const lumenDir = home
    ? existingPath(path.join(home, ".local/share/Lumen"))
    : null;
  const cloudredirectDir = home
    ? existingPath(path.join(home, ".local/share/CloudRedirect"))
    : null;
  const millenniumPluginsDir =
    [path.join(rootDir, "ext/plugins"), path.join(rootDir, "plugins")].find(
      (p) => existingPath(p) !== null,
    ) ?? null;

  return {
    root_dir: rootDir,
    is_flatpak: isFlatpak,
    depotcache_dir: path.join(rootDir, "depotcache"),
    config_depotcache_dir: path.join(rootDir, "config/depotcache"),
    config_vdf_path: path.join(rootDir, "config/config.vdf"),
    stplugin_dir: path.join(rootDir, "config/stplug-in"),
    slssteam_dir: slssteamDir,
    slssteam_wrapper: slssteamWrapper,
    slssteam_so: slssteamSo,
    slssteam_config_path: slssteamConfigPath,
    lumen_dir: lumenDir,
    cloudredirect_dir: cloudredirectDir,
    millennium_plugins_dir: millenniumPluginsDir,
  };
}

export function isSteamEnvValid(env: SteamEnvironment): boolean {
  return Boolean(env.root_dir) && fs.existsSync(env.root_dir);
}

function queryWindowsRegistryValue(
  key: string,
  valueName: string,
): string | null {
  try {
    const out = execFileSync("reg", ["query", key, "/v", valueName], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      windowsHide: true,
    });
    const match = out.match(
      new RegExp(`${valueName}\\s+REG_\\w+\\s+(.+)`, "i"),
    );
    return match?.[1]?.trim() || null;
  } catch {
    return null;
  }
}

export function detectSteamEnvironment(
  overridePath?: string | null,
): SteamEnvironment | null {
  const trimmed = overridePath?.trim();
  if (trimmed && fs.existsSync(trimmed)) {
    return createSteamEnvironment(
      trimmed,
      trimmed.includes("com.valvesoftware.Steam"),
    );
  }

  if (process.platform === "linux") {
    const home = process.env.HOME || os.homedir();
    if (!home) return null;
    const candidates: Array<[string, boolean]> = [
      [path.join(home, ".local/share/Steam"), false],
      [path.join(home, ".steam/steam"), false],
      [path.join(home, ".steam/debian-installation"), false],
      [
        path.join(home, ".var/app/com.valvesoftware.Steam/.local/share/Steam"),
        true,
      ],
    ];
    for (const [candidate, isFlatpak] of candidates) {
      if (fs.existsSync(candidate)) {
        return createSteamEnvironment(candidate, isFlatpak);
      }
    }
    return null;
  }

  if (process.platform === "win32") {
    const hkcu = queryWindowsRegistryValue(
      "HKCU\\Software\\Valve\\Steam",
      "SteamPath",
    );
    if (hkcu && fs.existsSync(hkcu)) return createSteamEnvironment(hkcu, false);
    const hklm = queryWindowsRegistryValue(
      "HKLM\\SOFTWARE\\WOW6432Node\\Valve\\Steam",
      "InstallPath",
    );
    if (hklm && fs.existsSync(hklm)) return createSteamEnvironment(hklm, false);
    const fallback = "C:\\Program Files (x86)\\Steam";
    if (fs.existsSync(fallback)) return createSteamEnvironment(fallback, false);
    return null;
  }

  if (process.platform === "darwin") {
    const home = process.env.HOME || os.homedir();
    const macSteam = path.join(home, "Library/Application Support/Steam");
    if (fs.existsSync(macSteam)) return createSteamEnvironment(macSteam, false);
  }

  return null;
}
