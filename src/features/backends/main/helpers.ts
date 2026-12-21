import fsp from "node:fs/promises";
import path from "node:path";
import { AppError } from "@shared/main/error.ts";
import { generateLua, parseLua } from "@shared/steam/luaScript.ts";
import pLimit from "p-limit";
import type { DepotPayload, InstalledGame, InstallPayload } from "./types.ts";

const IO_CONCURRENCY = 32;
const DIGITS_RE = /^\d+$/;

interface LuaScanCacheEntry {
  mtimeMs: number;
  size: number;
  game: InstalledGame;
}

const luaScanCache = new Map<string, LuaScanCacheEntry>();

export function clearLuaScanCache(): void {
  luaScanCache.clear();
}

export function manifestFilenameFor(depot: DepotPayload): string {
  if (depot.manifest_filename) return depot.manifest_filename;
  const mid = depot.manifest_id ?? "0";
  return `${depot.depot_id}_${mid}.manifest`;
}

export function buildLuaFromPayload(payload: InstallPayload): string {
  return generateLua({
    app_id: payload.app_id,
    depots: payload.depots.map((d) => ({
      depot_id: d.depot_id,
      decryption_key: d.decryption_key,
      manifest_id: d.manifest_id,
      flags: 1,
    })),
    dlc_ids: payload.dlc_ids,
    tokens: payload.tokens,
  });
}

export async function writeManifestFiles(
  primaryDir: string,
  mirrorDir: string | null,
  payload: InstallPayload,
): Promise<number> {
  const manifestDepots = payload.depots.filter(
    (d) => d.manifest_bytes !== null,
  );
  await fsp.mkdir(primaryDir, { recursive: true });
  if (mirrorDir) {
    await fsp.mkdir(mirrorDir, { recursive: true });
  }
  if (manifestDepots.length === 0) return 0;

  const limit = pLimit(IO_CONCURRENCY);
  await Promise.all(
    manifestDepots.map((depot) =>
      limit(async () => {
        const bytes = depot.manifest_bytes;
        if (!bytes) return;
        const filename = manifestFilenameFor(depot);
        const writes: Array<Promise<unknown>> = [
          fsp.writeFile(path.join(primaryDir, filename), bytes),
        ];
        if (mirrorDir) {
          writes.push(
            fsp
              .writeFile(path.join(mirrorDir, filename), bytes)
              .catch(() => {}),
          );
        }
        await Promise.all(writes);
      }),
    ),
  );
  return manifestDepots.length;
}

export async function listLuaGamesInDir(dir: string): Promise<InstalledGame[]> {
  if (!dir) return [];
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return [];
  }

  const targets: Array<{ name: string; appId: number; fullPath: string }> = [];
  const activePaths = new Set<string>();
  for (const name of names) {
    if (!name.endsWith(".lua")) continue;
    const stem = name.slice(0, -4);
    if (!DIGITS_RE.test(stem)) continue;
    const fullPath = path.join(dir, name);
    activePaths.add(fullPath);
    targets.push({ name, appId: Number(stem), fullPath });
  }

  // Prune stale cache entries belonging to this directory
  const dirPrefix = dir.endsWith(path.sep) ? dir : `${dir}${path.sep}`;
  for (const cachedPath of luaScanCache.keys()) {
    if (cachedPath.startsWith(dirPrefix) && !activePaths.has(cachedPath)) {
      luaScanCache.delete(cachedPath);
    }
  }

  const limit = pLimit(IO_CONCURRENCY);
  const games = await Promise.all(
    targets.map(({ appId, fullPath }) =>
      limit(async (): Promise<InstalledGame | null> => {
        let stat: { mtimeMs: number; size: number };
        try {
          stat = await fsp.stat(fullPath);
        } catch {
          luaScanCache.delete(fullPath);
          return null;
        }

        const cached = luaScanCache.get(fullPath);
        if (
          cached &&
          cached.mtimeMs === stat.mtimeMs &&
          cached.size === stat.size
        ) {
          return { ...cached.game };
        }

        let content = "";
        try {
          content = await fsp.readFile(fullPath, "utf8");
        } catch {
          luaScanCache.delete(fullPath);
          return null;
        }
        const parsed = parseLua(content, appId);
        const manifestSummary: Array<[number, string]> = [];
        for (const d of parsed.depots) {
          if (d.manifest_id) {
            manifestSummary.push([d.depot_id, d.manifest_id]);
          }
        }
        const game: InstalledGame = {
          app_id: appId,
          depot_count: parsed.depots.length,
          manifest_count: manifestSummary.length,
          dlc_ids: parsed.dlc_ids,
          manifest_summary: manifestSummary,
        };
        luaScanCache.set(fullPath, {
          mtimeMs: stat.mtimeMs,
          size: stat.size,
          game,
        });
        return { ...game };
      }),
    ),
  );

  return games
    .filter((g): g is InstalledGame => g !== null)
    .sort((a, b) => a.app_id - b.app_id);
}

export async function updateLuaDlcsFile(
  luaPath: string,
  appId: number,
  dlcIds: number[],
): Promise<string> {
  let existing: string;
  try {
    existing = await fsp.readFile(luaPath, "utf8");
  } catch {
    throw AppError.backend(`Lua file not found for app ${appId}`);
  }
  const parsed = parseLua(existing, appId);
  parsed.dlc_ids = [...dlcIds];
  const updated = generateLua(parsed);
  await fsp.writeFile(luaPath, updated, "utf8");
  return updated;
}

export async function removeFileIfExists(filePath: string): Promise<void> {
  await fsp.unlink(filePath).catch(() => {});
}
