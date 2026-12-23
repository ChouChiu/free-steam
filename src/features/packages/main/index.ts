import fsp from "node:fs/promises";
import path from "node:path";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  appIdSchema,
  appIdsSchema,
  filePathSchema,
} from "@shared/ipc/schemas.ts";
import { zipAsync } from "@shared/main/archive.ts";
import { createLimiter } from "@shared/main/concurrency.ts";
import { AppError, formatError } from "@shared/main/error.ts";
import {
  luaTextToBundle,
  type ManifestBundle,
  parseManifestFilename,
  parseZipBytesAsync,
} from "@shared/main/manifest.ts";
import { parseLua } from "@shared/steam/luaScript.ts";
import type {
  AppConfig,
  BatchExportItemResult,
  InstallReport,
  PackagePreview,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { ipcMain } from "electron";

async function parseLocalPackage(filePath: string): Promise<ManifestBundle> {
  const ext = path.extname(filePath).replace(/^\./, "").toLowerCase();
  const basename = path.basename(filePath);
  const stem = path.basename(filePath, path.extname(filePath));

  if (ext === "zip") {
    const prefix = stem.split("_")[0] ?? "";
    const appIdHint = /^\d+$/.test(prefix) ? Number(prefix) : 0;
    return parseZipBytesAsync(
      appIdHint,
      "local-zip",
      await fsp.readFile(filePath),
    );
  }

  if (ext === "lua") {
    const fallbackAppId = /^\d+$/.test(stem) ? Number(stem) : null;
    const bundle = luaTextToBundle(
      0,
      "local-lua",
      await fsp.readFile(filePath, "utf8"),
      fallbackAppId,
    );
    if (!bundle?.app_id) {
      throw AppError.invalidInput(
        "Unable to infer AppID from Lua file; rename as <appid>.lua or include addappid(id)",
      );
    }
    return bundle;
  }

  if (ext === "manifest") {
    const parsedName = parseManifestFilename(basename);
    if (!parsedName) {
      throw AppError.invalidInput(
        `Invalid manifest filename format; expected <depotid>_<manifestid>.manifest (got: ${basename})`,
      );
    }
    const [depotId, manifestId] = parsedName;
    return {
      app_id: depotId,
      source_id: "local-manifest",
      depots: [
        {
          depot_id: depotId,
          manifest_id: manifestId,
          decryption_key: null,
          manifest_filename: basename,
          manifest_bytes: await fsp.readFile(filePath),
        },
      ],
      dlc_ids: [],
      tokens: [],
    };
  }

  throw AppError.invalidInput(
    `Unsupported file type: .${ext} (supported: .zip, .lua, .manifest)`,
  );
}

async function inspectLocalPackage(filePath: string): Promise<PackagePreview> {
  const bundle = await parseLocalPackage(filePath);
  return {
    app_id: bundle.app_id,
    file_kind: path.extname(filePath).replace(/^\./, "").toLowerCase(),
    source_path: filePath,
    depot_count: bundle.depots.length,
    manifest_count: bundle.depots.filter(
      (depot) => depot.manifest_id !== null || depot.manifest_bytes !== null,
    ).length,
    dlc_ids: bundle.dlc_ids,
    token_count: bundle.tokens.length,
    has_decryption_keys: bundle.depots.some((depot) =>
      Boolean(depot.decryption_key?.trim()),
    ),
  };
}

async function exportGameZip(
  env: SteamEnvironment,
  appId: number,
  outputPath: string,
): Promise<number> {
  const zipEntries: Record<string, Uint8Array> = {};
  const manifestTargets: [number, string][] = [];
  let filesWritten = 0;

  try {
    const luaText = await fsp.readFile(
      path.join(env.stplugin_dir, `${appId}.lua`),
      "utf8",
    );
    for (const depot of parseLua(luaText, appId).depots) {
      if (depot.manifest_id) {
        manifestTargets.push([depot.depot_id, depot.manifest_id]);
      }
    }
    zipEntries[`${appId}.lua`] = Buffer.from(luaText);
    filesWritten++;
  } catch {
    // Lua file is optional for VDF-only games
  }

  const limit = createLimiter(12);
  await Promise.all(
    manifestTargets.map(([depotId, manifestId]) =>
      limit(async () => {
        const filename = `${depotId}_${manifestId}.manifest`;
        for (const dir of [env.depotcache_dir, env.config_depotcache_dir]) {
          const bytes = await fsp
            .readFile(path.join(dir, filename))
            .catch(() => null);
          if (bytes) {
            zipEntries[`depotcache/${filename}`] = bytes;
            filesWritten++;
            return;
          }
        }
      }),
    ),
  );

  await fsp.mkdir(path.dirname(outputPath) || ".", { recursive: true });
  await fsp.writeFile(outputPath, await zipAsync(zipEntries, { level: 1 }));
  return filesWritten;
}

export interface PackagesIpcDeps {
  configRef: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  installBundle: (
    bundle: ManifestBundle,
    env: SteamEnvironment,
    config: AppConfig,
  ) => Promise<InstallReport>;
  emitLibraryUpdated: () => void;
}

export function registerPackagesIpc(deps: PackagesIpcDeps): void {
  const channels = IPC_CHANNELS.packages;

  ipcMain.handle(channels.inspectLocal, (_event, rawPath: unknown) =>
    inspectLocalPackage(filePathSchema.parse(rawPath)),
  );

  ipcMain.handle(channels.importLocal, async (_event, rawPath: unknown) => {
    const bundle = await parseLocalPackage(filePathSchema.parse(rawPath));
    const report = await deps.installBundle(
      bundle,
      deps.steamEnv(),
      deps.configRef() as AppConfig,
    );
    deps.emitLibraryUpdated();
    return report;
  });

  ipcMain.handle(
    channels.exportGame,
    (_event, rawAppId: unknown, rawOutputPath: unknown) =>
      exportGameZip(
        deps.steamEnv(),
        appIdSchema.parse(rawAppId),
        filePathSchema.parse(rawOutputPath),
      ),
  );

  ipcMain.handle(
    channels.batchExportGames,
    async (
      _event,
      rawAppIds: unknown,
      rawOutputDir: unknown,
    ): Promise<BatchExportItemResult[]> => {
      const appIds = appIdsSchema.parse(rawAppIds);
      const outputDir = filePathSchema.parse(rawOutputDir);
      await fsp.mkdir(outputDir, { recursive: true });
      const limit = createLimiter(4);
      const env = deps.steamEnv();

      return Promise.all(
        appIds.map((app_id) =>
          limit(async () => {
            const output_path = path.join(outputDir, `${app_id}.zip`);
            try {
              return {
                app_id,
                ok: true,
                files_written: await exportGameZip(env, app_id, output_path),
                output_path,
                error: null,
              };
            } catch (error) {
              return {
                app_id,
                ok: false,
                files_written: 0,
                output_path,
                error: formatError(error),
              };
            }
          }),
        ),
      );
    },
  );
}
