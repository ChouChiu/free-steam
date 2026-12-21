import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { APP_VERSION } from "@shared/main/net.ts";
import type {
  AppConfig,
  BackendId,
  SteamEnvironment,
} from "@shared/types/index.ts";
import semver from "semver";

export function normalizeVersion(raw: string): string {
  const trimmed = raw.trim();
  return trimmed.startsWith("v") || trimmed.startsWith("V")
    ? trimmed.slice(1).trim()
    : trimmed;
}

function parseSemverNormalized(normalized: string): semver.SemVer | null {
  if (!normalized) return null;
  return (
    semver.parse(normalized) ??
    semver.coerce(normalized, { includePrerelease: true })
  );
}

export function compareSemver(a: string, b: string): -1 | 0 | 1 | null {
  const va = parseSemverNormalized(normalizeVersion(a));
  const vb = parseSemverNormalized(normalizeVersion(b));
  return va && vb ? semver.compare(va, vb) : null;
}

export function hasNewerVersion(
  local: string | null,
  latest: string | null,
): boolean {
  if (!local || !latest) return false;
  const nLoc = normalizeVersion(local);
  const nLat = normalizeVersion(latest);
  if (!nLoc || !nLat) return false;
  if (nLoc.startsWith("local (")) return true;
  const va = parseSemverNormalized(nLat);
  const vb = parseSemverNormalized(nLoc);
  return va && vb ? semver.compare(va, vb) === 1 : nLoc !== nLat;
}

function readFirstVersionFile(
  dirs: string[],
  filenames: string[],
): string | null {
  for (const dir of dirs) {
    for (const name of filenames) {
      try {
        const text = fs.readFileSync(path.join(dir, name), "utf8");
        const first = text.split(/\r?\n/, 1)[0]?.trim() ?? "";
        if (first) return first;
      } catch {
        // Missing or unreadable marker
      }
    }
  }
  return null;
}

function fileMtimeLabel(filePath: string | null): string | null {
  if (!filePath) return null;
  try {
    return `local (${fs.statSync(filePath).mtime.toISOString().slice(0, 10)})`;
  } catch {
    return null;
  }
}

export function detectLocalVersion(
  id: BackendId,
  env: SteamEnvironment,
  _cfg: AppConfig,
): string | null {
  switch (id) {
    case "slsteam_moon": {
      const dirs = [env.lumen_dir, env.slssteam_dir].filter(
        (d): d is string => d !== null,
      );
      return (
        readFirstVersionFile(dirs, [
          ".freesteam-version",
          "VERSION",
          "version.txt",
          "luatools/version.txt",
        ]) ??
        fileMtimeLabel(env.slssteam_so) ??
        fileMtimeLabel(env.lumen_dir)
      );
    }
    case "slssteam": {
      const dirs = env.slssteam_dir ? [env.slssteam_dir] : [];
      return (
        readFirstVersionFile(dirs, [
          ".freesteam-version",
          "VERSION",
          "version.txt",
        ]) ?? fileMtimeLabel(env.slssteam_so)
      );
    }
    case "millennium": {
      const dirs: string[] = [];
      const home = process.env.HOME || os.homedir();
      if (home) {
        const ml = path.join(home, ".local/share/millennium");
        if (fs.existsSync(ml)) dirs.push(ml);
      }
      if (env.root_dir) {
        const ext = path.join(env.root_dir, "ext");
        if (fs.existsSync(ext)) dirs.push(ext);
      }
      if (env.millennium_plugins_dir) dirs.push(env.millennium_plugins_dir);
      return readFirstVersionFile(dirs, [
        ".freesteam-version",
        "VERSION",
        "version.txt",
      ]);
    }
    case "manual_export":
      return `v${APP_VERSION}`;
    case "lua_plugin":
    case "greenluma":
      return null;
  }
}
