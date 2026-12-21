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
  removeFileIfExists,
  updateLuaDlcsFile,
  writeManifestFiles,
} from "./helpers.ts";
import type {
  BackendAdapter,
  BackendInstallReport,
  InstalledGame,
  InstallPayload,
} from "./types.ts";

export interface LuaBackendSpec {
  readonly id: BackendId;
  readonly displayName: string;
  readonly platform: BackendPlatform;
  detect: (env: SteamEnvironment, cfg: AppConfig) => BackendStatus;
  manifestDirs: (
    env: SteamEnvironment,
  ) => [primary: string, mirror: string | null];
  extraLuaDir?: (env: SteamEnvironment) => string | null;
  onUninstall?: (appId: number) => Promise<void>;
}

/**
 * Shared declarative factory eliminating duplicated install/list/updateDlcs/uninstall
 * logic across Lua-based backends (`slsteam_moon`, `lua_plugin`, `millennium`).
 */
export function createLuaBackend(spec: LuaBackendSpec): BackendAdapter {
  return {
    id: spec.id,
    displayName: spec.displayName,
    platform: spec.platform,
    detect: spec.detect,

    listInstalled(env: SteamEnvironment): Promise<InstalledGame[]> {
      return listLuaGamesInDir(env.stplugin_dir);
    },

    async install(
      env: SteamEnvironment,
      _cfg: AppConfig,
      payload: InstallPayload,
    ): Promise<BackendInstallReport> {
      if (!isSteamEnvValid(env)) throw AppError.steamNotFound();

      const [primaryDir, mirrorDir] = spec.manifestDirs(env);
      const luaContent = buildLuaFromPayload(payload);
      const luaPath = path.join(env.stplugin_dir, `${payload.app_id}.lua`);
      const mirrorLuaDir = spec.extraLuaDir?.(env) ?? null;

      const writePrimaryLua = fsp
        .mkdir(env.stplugin_dir, { recursive: true })
        .then(() => fsp.writeFile(luaPath, luaContent, "utf8"));

      const tasks: [Promise<number>, Promise<void>, ...Array<Promise<void>>] = [
        writeManifestFiles(primaryDir, mirrorDir, payload),
        writePrimaryLua,
      ];

      if (mirrorLuaDir) {
        tasks.push(
          fsp
            .mkdir(mirrorLuaDir, { recursive: true })
            .then(() =>
              fsp.writeFile(
                path.join(mirrorLuaDir, `${payload.app_id}.lua`),
                luaContent,
                "utf8",
              ),
            )
            .catch(() => {}),
        );
      }

      const [manifestCount] = await Promise.all(tasks);
      const filesWritten = manifestCount + 1;

      return {
        app_id: payload.app_id,
        files_written: filesWritten,
        message: `Written to ${luaPath}`,
      };
    },

    async updateDlcs(
      env: SteamEnvironment,
      _cfg: AppConfig,
      appId: number,
      dlcIds: number[],
    ): Promise<void> {
      const updated = await updateLuaDlcsFile(
        path.join(env.stplugin_dir, `${appId}.lua`),
        appId,
        dlcIds,
      );
      const mirrorLuaDir = spec.extraLuaDir?.(env) ?? null;
      if (mirrorLuaDir && fs.existsSync(mirrorLuaDir)) {
        await fsp
          .writeFile(path.join(mirrorLuaDir, `${appId}.lua`), updated, "utf8")
          .catch(() => {});
      }
    },

    async uninstall(
      env: SteamEnvironment,
      _cfg: AppConfig,
      appId: number,
    ): Promise<void> {
      await removeFileIfExists(path.join(env.stplugin_dir, `${appId}.lua`));
      const mirrorLuaDir = spec.extraLuaDir?.(env) ?? null;
      if (mirrorLuaDir) {
        await removeFileIfExists(path.join(mirrorLuaDir, `${appId}.lua`));
      }
      if (spec.onUninstall) {
        await spec.onUninstall(appId);
      }
    },
  };
}
