import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { AppError } from "@shared/main/error.ts";
import { isSteamEnvValid } from "@shared/steam/detect.ts";
import type {
  AppConfig,
  BackendId,
  BackendPlatform,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import {
  buildLuaFromPayload,
  listLuaGamesInDir,
  mergeLuaDlcsFile,
  updateLuaDlcsFile,
  writeManifestFiles,
} from "./helpers.ts";
import { BACKEND_DISPLAY_NAMES, type BackendAdapter } from "./types.ts";

export interface LuaBackendSpec {
  id: BackendId;
  platform: BackendPlatform;
  detect: (env: SteamEnvironment, config: AppConfig) => BackendStatus;
  manifestDirs: (
    env: SteamEnvironment,
    config: AppConfig,
  ) => [string, string | null];
  luaDir?: (env: SteamEnvironment, config: AppConfig) => string;
  mirrorLuaDir?: (env: SteamEnvironment) => string | null;
  requiresSteam?: boolean;
  skipMissingOnDlcUpdate?: boolean;
  installVerb?: string;
  onUninstall?: (appId: number) => Promise<void>;
}

export function createLuaBackend(spec: LuaBackendSpec): BackendAdapter {
  const resolveLuaDir = (env: SteamEnvironment, config: AppConfig) =>
    spec.luaDir ? spec.luaDir(env, config) : env.stplugin_dir;

  return {
    id: spec.id,
    displayName: BACKEND_DISPLAY_NAMES[spec.id],
    platform: spec.platform,
    detect: spec.detect,
    listInstalled: (env, config) =>
      listLuaGamesInDir(resolveLuaDir(env, config)),

    async install(env, config, payload) {
      if (spec.requiresSteam !== false && !isSteamEnvValid(env)) {
        throw AppError.steamNotFound();
      }
      const primaryLuaDir = resolveLuaDir(env, config);
      const primaryLuaPath = path.join(primaryLuaDir, `${payload.app_id}.lua`);
      const luaText = buildLuaFromPayload(payload);
      const [primaryManifestDir, secondaryManifestDir] = spec.manifestDirs(
        env,
        config,
      );
      const mirrorLuaDir = spec.mirrorLuaDir?.(env) ?? null;

      const writes: Promise<unknown>[] = [
        writeManifestFiles(primaryManifestDir, secondaryManifestDir, payload),
        fsp
          .mkdir(primaryLuaDir, { recursive: true })
          .then(() => fsp.writeFile(primaryLuaPath, luaText, "utf8")),
      ];
      if (mirrorLuaDir) {
        writes.push(
          fsp
            .mkdir(mirrorLuaDir, { recursive: true })
            .then(() =>
              fsp.writeFile(
                path.join(mirrorLuaDir, `${payload.app_id}.lua`),
                luaText,
                "utf8",
              ),
            )
            .catch(() => undefined),
        );
      }

      const [manifestsWritten] = (await Promise.all(writes)) as [number];
      return {
        app_id: payload.app_id,
        files_written: manifestsWritten + 1,
        message: `${spec.installVerb ?? "Written"} to ${primaryLuaPath}`,
      };
    },

    async updateDlcs(env, config, appId, dlcIds) {
      const luaPath = path.join(resolveLuaDir(env, config), `${appId}.lua`);
      if (spec.skipMissingOnDlcUpdate && !fs.existsSync(luaPath)) return;
      const updatedLua = await updateLuaDlcsFile(luaPath, appId, dlcIds);
      const mirrorLuaDir = spec.mirrorLuaDir?.(env) ?? null;
      if (mirrorLuaDir && fs.existsSync(mirrorLuaDir)) {
        await fsp
          .writeFile(
            path.join(mirrorLuaDir, `${appId}.lua`),
            updatedLua,
            "utf8",
          )
          .catch(() => undefined);
      }
    },

    async mergeDlcs(env, config, payload, options) {
      if (spec.requiresSteam !== false && !isSteamEnvValid(env)) {
        throw AppError.steamNotFound();
      }
      const primaryLuaDir = resolveLuaDir(env, config);
      const primaryLuaPath = path.join(primaryLuaDir, `${payload.app_id}.lua`);
      const [primaryManifestDir, secondaryManifestDir] = spec.manifestDirs(
        env,
        config,
      );
      const mirrorLuaDir = spec.mirrorLuaDir?.(env) ?? null;

      const [manifestsWritten, merged] = await Promise.all([
        writeManifestFiles(primaryManifestDir, secondaryManifestDir, payload),
        mergeLuaDlcsFile(
          primaryLuaPath,
          payload,
          options?.replaceDlcIds ?? false,
        ),
      ]);

      if (mirrorLuaDir) {
        await fsp
          .mkdir(mirrorLuaDir, { recursive: true })
          .then(() =>
            fsp.writeFile(
              path.join(mirrorLuaDir, `${payload.app_id}.lua`),
              merged.luaText,
              "utf8",
            ),
          )
          .catch(() => undefined);
      }

      return {
        added_depots: merged.addedDepots,
        manifests_written: manifestsWritten,
        message: `${spec.installVerb ?? "Merged"} DLCs into ${primaryLuaPath}`,
      };
    },

    async uninstall(env, config, appId) {
      const luaPath = path.join(resolveLuaDir(env, config), `${appId}.lua`);
      await fsp.unlink(luaPath).catch(() => undefined);
      const mirrorLuaDir = spec.mirrorLuaDir?.(env) ?? null;
      if (mirrorLuaDir) {
        await fsp
          .unlink(path.join(mirrorLuaDir, `${appId}.lua`))
          .catch(() => undefined);
      }
      await spec.onUninstall?.(appId);
    },
  };
}
