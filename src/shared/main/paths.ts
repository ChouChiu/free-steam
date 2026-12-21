import os from "node:os";
import path from "node:path";

export interface ProjectPaths {
  dataLocalDir: string;
  cacheDir: string;
}

export function getProjectPaths(): ProjectPaths {
  const home = os.homedir();
  if (process.platform === "win32") {
    const localAppData =
      process.env.LOCALAPPDATA || path.join(home, "AppData", "Local");
    const baseLocal = path.join(localAppData, "freesteam", "free-steam");
    return {
      dataLocalDir: path.join(baseLocal, "data"),
      cacheDir: path.join(baseLocal, "cache"),
    };
  }

  if (process.platform === "darwin") {
    const appSupport = path.join(
      home,
      "Library",
      "Application Support",
      "io.freesteam.free-steam",
    );
    return {
      dataLocalDir: appSupport,
      cacheDir: path.join(home, "Library", "Caches", "io.freesteam.free-steam"),
    };
  }

  const xdgData =
    process.env.XDG_DATA_HOME || path.join(home, ".local", "share");
  const xdgCache = process.env.XDG_CACHE_HOME || path.join(home, ".cache");
  return {
    dataLocalDir: path.join(xdgData, "free-steam"),
    cacheDir: path.join(xdgCache, "free-steam"),
  };
}

export function defaultDbPath(): string {
  return path.join(getProjectPaths().dataLocalDir, "freesteam.db");
}

export function defaultCoverCacheDir(): string {
  return path.join(getProjectPaths().cacheDir, "covers");
}

export function defaultExportDir(): string {
  return path.join(getProjectPaths().dataLocalDir, "exports");
}
