import fsp from "node:fs/promises";
import path from "node:path";
import { createLimiter } from "@shared/main/concurrency.ts";
import { AppError } from "@shared/main/error.ts";
import { generateLua, parseLua } from "@shared/steam/luaScript.ts";
import { writeDepotKeysAtomicAsync } from "@shared/steam/vdf.ts";
import type { SteamEnvironment } from "@shared/types/index.ts";
import type { DepotPayload, InstalledGame, InstallPayload } from "./types.ts";

interface CachedLuaEntry {
  mtimeMs: number;
  size: number;
  game: InstalledGame;
}

const luaScanCache = new Map<string, CachedLuaEntry>();

export function clearLuaScanCache(): void {
  luaScanCache.clear();
}

export function manifestFilenameFor(depot: DepotPayload): string {
  return (
    depot.manifest_filename ??
    `${depot.depot_id}_${depot.manifest_id ?? "0"}.manifest`
  );
}

export function buildLuaFromPayload(payload: InstallPayload): string {
  return generateLua({
    app_id: payload.app_id,
    depots: payload.depots.map((depot) => ({
      depot_id: depot.depot_id,
      decryption_key: depot.decryption_key,
      manifest_id: depot.manifest_id,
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
  const depotsWithBytes = payload.depots.filter(
    (depot) => depot.manifest_bytes !== null,
  );
  await fsp.mkdir(primaryDir, { recursive: true });
  if (mirrorDir) await fsp.mkdir(mirrorDir, { recursive: true });
  if (!depotsWithBytes.length) return 0;

  const limit = createLimiter(32);
  await Promise.all(
    depotsWithBytes.map((depot) =>
      limit(async () => {
        if (!depot.manifest_bytes) return;
        const filename = manifestFilenameFor(depot);
        const writes = [
          fsp.writeFile(path.join(primaryDir, filename), depot.manifest_bytes),
        ];
        if (mirrorDir) {
          writes.push(
            fsp
              .writeFile(path.join(mirrorDir, filename), depot.manifest_bytes)
              .catch(() => {}),
          );
        }
        await Promise.all(writes);
      }),
    ),
  );
  return depotsWithBytes.length;
}

export async function installVdfAndManifests(
  env: SteamEnvironment,
  payload: InstallPayload,
): Promise<number> {
  let filesWritten = await writeManifestFiles(
    env.depotcache_dir,
    null,
    payload,
  );
  const depotKeys = payload.depots
    .filter((depot): depot is DepotPayload & { decryption_key: string } =>
      Boolean(depot.decryption_key),
    )
    .map((depot): [number, string] => [depot.depot_id, depot.decryption_key]);
  if (depotKeys.length) {
    await writeDepotKeysAtomicAsync(env.config_vdf_path, depotKeys);
    filesWritten++;
  }
  return filesWritten;
}

export async function listLuaGamesInDir(dir: string): Promise<InstalledGame[]> {
  if (!dir) return [];
  const filenames = await fsp.readdir(dir).catch(() => null);
  if (!filenames) return [];

  const targets: [number, string][] = [];
  const activePaths = new Set<string>();
  for (const filename of filenames) {
    const match = filename.match(/^(\d+)\.lua$/);
    if (!match) continue;
    const filePath = path.join(dir, filename);
    activePaths.add(filePath);
    targets.push([Number(match[1]), filePath]);
  }

  const dirPrefix = dir.endsWith(path.sep) ? dir : `${dir}${path.sep}`;
  for (const cachedPath of luaScanCache.keys()) {
    if (cachedPath.startsWith(dirPrefix) && !activePaths.has(cachedPath)) {
      luaScanCache.delete(cachedPath);
    }
  }

  const limit = createLimiter(32);
  const games = await Promise.all(
    targets.map(([appId, filePath]) =>
      limit(async (): Promise<InstalledGame | null> => {
        try {
          const stat = await fsp.stat(filePath);
          const cached = luaScanCache.get(filePath);
          if (
            cached &&
            cached.mtimeMs === stat.mtimeMs &&
            cached.size === stat.size
          ) {
            return { ...cached.game };
          }
          const parsed = parseLua(await fsp.readFile(filePath, "utf8"), appId);
          const manifestSummary = parsed.depots
            .filter((depot): depot is typeof depot & { manifest_id: string } =>
              Boolean(depot.manifest_id),
            )
            .map((depot): [number, string] => [
              depot.depot_id,
              depot.manifest_id,
            ]);
          const game: InstalledGame = {
            app_id: appId,
            depot_count: parsed.depots.length,
            manifest_count: manifestSummary.length,
            dlc_ids: parsed.dlc_ids,
            manifest_summary: manifestSummary,
          };
          luaScanCache.set(filePath, {
            mtimeMs: stat.mtimeMs,
            size: stat.size,
            game,
          });
          return { ...game };
        } catch {
          luaScanCache.delete(filePath);
          return null;
        }
      }),
    ),
  );

  return games
    .filter((game): game is InstalledGame => game !== null)
    .sort((a, b) => a.app_id - b.app_id);
}

export async function updateLuaDlcsFile(
  luaPath: string,
  appId: number,
  dlcIds: number[],
): Promise<string> {
  const existing = await fsp.readFile(luaPath, "utf8").catch(() => null);
  if (existing === null) {
    throw AppError.backend(`Lua file not found for app ${appId}`);
  }
  const parsed = parseLua(existing, appId);
  parsed.dlc_ids = [...dlcIds];
  const updated = generateLua(parsed);
  await fsp.writeFile(luaPath, updated, "utf8");
  return updated;
}

export async function mergeLuaDlcsFile(
  luaPath: string,
  payload: InstallPayload,
  replaceDlcIds = false,
): Promise<{ luaText: string; addedDepots: number }> {
  const existing = await fsp.readFile(luaPath, "utf8").catch(() => null);
  await fsp.mkdir(path.dirname(luaPath), { recursive: true });

  if (existing === null) {
    const luaText = buildLuaFromPayload(payload);
    await fsp.writeFile(luaPath, luaText, "utf8");
    return { luaText, addedDepots: payload.depots.length };
  }

  const parsed = parseLua(existing, payload.app_id);
  const byDepotId = new Map(
    parsed.depots.map((depot) => [depot.depot_id, depot]),
  );
  let addedDepots = 0;

  for (const incoming of payload.depots) {
    const current = byDepotId.get(incoming.depot_id);
    if (!current) {
      const created = {
        depot_id: incoming.depot_id,
        decryption_key: incoming.decryption_key,
        manifest_id: incoming.manifest_id,
        flags: 1,
      };
      parsed.depots.push(created);
      byDepotId.set(created.depot_id, created);
      addedDepots++;
    } else {
      if (!current.decryption_key && incoming.decryption_key) {
        current.decryption_key = incoming.decryption_key;
      }
      if (!current.manifest_id && incoming.manifest_id) {
        current.manifest_id = incoming.manifest_id;
      }
    }
  }
  if (addedDepots > 0) {
    parsed.depots.sort((a, b) => a.depot_id - b.depot_id);
  }

  parsed.dlc_ids = replaceDlcIds
    ? [...new Set(payload.dlc_ids)].sort((a, b) => a - b)
    : [...new Set([...parsed.dlc_ids, ...payload.dlc_ids])].sort(
        (a, b) => a - b,
      );

  const tokenIds = new Set(parsed.tokens.map(([id]) => id));
  for (const token of payload.tokens) {
    if (!tokenIds.has(token[0])) {
      parsed.tokens.push(token);
      tokenIds.add(token[0]);
    }
  }

  const luaText = generateLua(parsed);
  await fsp.writeFile(luaPath, luaText, "utf8");
  return { luaText, addedDepots };
}
