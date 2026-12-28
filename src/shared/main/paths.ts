import os from "node:os";
import path from "node:path";

function getProjectPaths() {
  const h = os.homedir();
  const j = path.join;
  if (process.platform === "win32") {
    const b = j(
      process.env.LOCALAPPDATA || j(h, "AppData", "Local"),
      "freesteam",
      "free-steam",
    );
    return { dataLocalDir: j(b, "data"), cacheDir: j(b, "cache") };
  }
  if (process.platform === "darwin") {
    return {
      dataLocalDir: j(
        h,
        "Library",
        "Application Support",
        "io.freesteam.free-steam",
      ),
      cacheDir: j(h, "Library", "Caches", "io.freesteam.free-steam"),
    };
  }
  return {
    dataLocalDir: j(
      process.env.XDG_DATA_HOME || j(h, ".local", "share"),
      "free-steam",
    ),
    cacheDir: j(process.env.XDG_CACHE_HOME || j(h, ".cache"), "free-steam"),
  };
}
export const defaultDbPath = () =>
  path.join(getProjectPaths().dataLocalDir, "freesteam.db");
export const defaultCoverCacheDir = () =>
  path.join(getProjectPaths().cacheDir, "covers");
export const defaultExportDir = () =>
  path.join(getProjectPaths().dataLocalDir, "exports");
export const defaultUpdateCacheDir = () =>
  path.join(getProjectPaths().cacheDir, "updates");
