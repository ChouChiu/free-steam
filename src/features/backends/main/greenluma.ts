import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { AppError } from "@shared/main/error.ts";
import { writeDepotKeysAtomicAsync } from "@shared/steam/vdf.ts";
import type {
  AppConfig,
  BackendStatus,
  SteamEnvironment,
} from "@shared/types/index.ts";
import { writeManifestFiles } from "./helpers.ts";
import {
  BACKEND_DISPLAY_NAMES,
  type BackendAdapter,
  type BackendInstallReport,
  type InstalledGame,
  type InstallPayload,
} from "./types.ts";
import { upstreamRepoFor } from "./updates/releaseChecker.ts";
import { detectLocalVersion } from "./updates/version.ts";

export const GREENLUMA_MAX_APPIDS = 128;

export function readGreenLumaAppList(dir: string): Set<number> {
  const set = new Set<number>();
  if (!dir || !fs.existsSync(dir)) return set;

  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith(".txt")) continue;
    try {
      const text = fs.readFileSync(path.join(dir, name), "utf8").trim();
      if (/^\d+$/.test(text)) set.add(Number(text));
    } catch {
      // Skip unreadable file
    }
  }
  return set;
}

export function writeGreenLumaAppList(dir: string, ids: Set<number>): void {
  if (ids.size > GREENLUMA_MAX_APPIDS) {
    throw AppError.backend(
      `GreenLuma AppList exceeds maximum of ${GREENLUMA_MAX_APPIDS} AppIDs (got ${ids.size})`,
    );
  }
  fs.mkdirSync(dir, { recursive: true });

  for (const name of fs.readdirSync(dir)) {
    if (name.endsWith(".txt")) {
      try {
        fs.unlinkSync(path.join(dir, name));
      } catch {
        // Non-fatal
      }
    }
  }

  const sorted = Array.from(ids).sort((a, b) => a - b);
  sorted.forEach((id, idx) => {
    fs.writeFileSync(path.join(dir, `${idx}.txt`), String(id), "utf8");
  });
}

async function readGreenLumaAppListAsync(dir: string): Promise<Set<number>> {
  const set = new Set<number>();
  if (!dir) return set;
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return set;
  }
  await Promise.all(
    names
      .filter((n) => n.endsWith(".txt"))
      .map(async (name) => {
        try {
          const text = (
            await fsp.readFile(path.join(dir, name), "utf8")
          ).trim();
          if (/^\d+$/.test(text)) set.add(Number(text));
        } catch {
          // Skip unreadable file
        }
      }),
  );
  return set;
}

async function writeGreenLumaAppListAsync(
  dir: string,
  ids: Set<number>,
): Promise<void> {
  if (ids.size > GREENLUMA_MAX_APPIDS) {
    throw AppError.backend(
      `GreenLuma AppList exceeds maximum of ${GREENLUMA_MAX_APPIDS} AppIDs (got ${ids.size})`,
    );
  }
  await fsp.mkdir(dir, { recursive: true });
  const existing = await fsp.readdir(dir).catch(() => [] as string[]);
  await Promise.all(
    existing
      .filter((n) => n.endsWith(".txt"))
      .map((name) => fsp.unlink(path.join(dir, name)).catch(() => {})),
  );
  const sorted = Array.from(ids).sort((a, b) => a - b);
  await Promise.all(
    sorted.map((id, idx) =>
      fsp.writeFile(path.join(dir, `${idx}.txt`), String(id), "utf8"),
    ),
  );
}

export class GreenLumaAdapter implements BackendAdapter {
  readonly id = "greenluma" as const;
  readonly displayName = BACKEND_DISPLAY_NAMES.greenluma;
  readonly platform = "windows" as const;

  private appListDir(cfg: AppConfig, env: SteamEnvironment): string {
    return path.join(cfg.greenluma_dir || env.root_dir, "AppList");
  }

  detect(env: SteamEnvironment, cfg: AppConfig): BackendStatus {
    const glDir = cfg.greenluma_dir || env.root_dir;
    const applist = path.join(glDir, "AppList");
    const injector = path.join(glDir, "DLLInjector.exe");
    const hasApplist = Boolean(glDir) && fs.existsSync(applist);
    const hasInjector = Boolean(glDir) && fs.existsSync(injector);
    const count = hasApplist ? readGreenLumaAppList(applist).size : 0;

    const installed = hasApplist || hasInjector;
    const ready = hasApplist && hasInjector;

    return {
      id: this.id,
      display_name: this.displayName,
      platform: this.platform,
      installed,
      ready,
      summary: ready
        ? `就绪 (${count}/${GREENLUMA_MAX_APPIDS})`
        : hasApplist
          ? `缺少 DLLInjector.exe (${count}/${GREENLUMA_MAX_APPIDS})`
          : "未配置",
      details: `目录: ${glDir} · AppList ${hasApplist ? "✓" : "×"} · DLLInjector ${hasInjector ? "✓" : "×"}`,
      install_hint:
        "在设置中指定 GreenLuma 目录（包含 AppList 与 DLLInjector.exe）",
      local_version: detectLocalVersion(this.id, env, cfg),
      upstream_repo: upstreamRepoFor(this.id),
      can_auto_install: false,
    };
  }

  async listInstalled(
    env: SteamEnvironment,
    cfg: AppConfig,
  ): Promise<InstalledGame[]> {
    const ids = Array.from(
      await readGreenLumaAppListAsync(this.appListDir(cfg, env)),
    ).sort((a, b) => a - b);
    return ids.map((appId) => ({
      app_id: appId,
      depot_count: 0,
      manifest_count: 0,
      dlc_ids: [],
      manifest_summary: [],
    }));
  }

  async install(
    env: SteamEnvironment,
    cfg: AppConfig,
    payload: InstallPayload,
  ): Promise<BackendInstallReport> {
    const applist = this.appListDir(cfg, env);
    const ids = await readGreenLumaAppListAsync(applist);
    ids.add(payload.app_id);
    for (const dlc of payload.dlc_ids) {
      ids.add(dlc);
    }

    if (ids.size > GREENLUMA_MAX_APPIDS) {
      throw AppError.backend(
        `GreenLuma AppList 上限为 ${GREENLUMA_MAX_APPIDS} 个 AppID，添加后将达到 ${ids.size} 个`,
      );
    }

    let filesWritten = await writeManifestFiles(
      env.depotcache_dir,
      null,
      payload,
    );
    const keyUpdates: Array<[number, string]> = [];
    for (const depot of payload.depots) {
      if (depot.decryption_key) {
        keyUpdates.push([depot.depot_id, depot.decryption_key]);
      }
    }

    if (keyUpdates.length > 0) {
      await writeDepotKeysAtomicAsync(env.config_vdf_path, keyUpdates);
      filesWritten += 1;
    }

    await writeGreenLumaAppListAsync(applist, ids);
    filesWritten += 1;

    return {
      app_id: payload.app_id,
      files_written: filesWritten,
      message: `AppList updated (${ids.size}/${GREENLUMA_MAX_APPIDS})`,
    };
  }

  async updateDlcs(
    env: SteamEnvironment,
    cfg: AppConfig,
    appId: number,
    dlcIds: number[],
  ): Promise<void> {
    const applist = this.appListDir(cfg, env);
    const ids = await readGreenLumaAppListAsync(applist);
    ids.add(appId);
    for (const dlc of dlcIds) {
      ids.add(dlc);
    }
    await writeGreenLumaAppListAsync(applist, ids);
  }

  async uninstall(
    env: SteamEnvironment,
    cfg: AppConfig,
    appId: number,
  ): Promise<void> {
    const applist = this.appListDir(cfg, env);
    const ids = await readGreenLumaAppListAsync(applist);
    ids.delete(appId);
    await writeGreenLumaAppListAsync(applist, ids);
  }
}
