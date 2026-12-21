import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { AppError } from "@shared/main/error.ts";
import {
  drainResponse,
  githubGet,
  type HttpClientPool,
} from "@shared/main/net.ts";
import { isSteamEnvValid } from "@shared/steam/detect.ts";
import type {
  AppConfig,
  BackendId,
  BackendInstallResult,
  BackendUpdateInfo,
  SteamEnvironment,
} from "@shared/types/index.ts";
import {
  backupExistingFile,
  extractZipSafely,
  pathExists,
  writeVersionMarker,
} from "./extract.ts";
import { checkBackendUpdate, truncateChars } from "./releaseChecker.ts";
import { runCommandAsync, runInstallScript } from "./runner.ts";

function requireHomeDir(): string {
  const home = process.env.HOME || os.homedir();
  if (!home) throw AppError.backend("HOME environment variable is not set");
  return home;
}

interface StrategyContext {
  id: BackendId;
  bytes: Uint8Array;
  info: BackendUpdateInfo;
  env: SteamEnvironment;
  cfg: AppConfig;
}

const INSTALL_STRATEGIES: Partial<
  Record<BackendId, (ctx: StrategyContext) => Promise<BackendInstallResult>>
> = {
  slsteam_moon: async ({ id, bytes, info, cfg }) => {
    const home = requireHomeDir();
    const combined = await runInstallScript(bytes, "luatools-moon", cfg);
    if (info.latest_version) {
      await Promise.all([
        writeVersionMarker(
          path.join(home, ".local/share/Lumen"),
          info.latest_version,
        ),
        writeVersionMarker(
          path.join(home, ".local/share/SLSsteam"),
          info.latest_version,
        ),
      ]);
    }
    return {
      backend_id: id,
      version: info.latest_version,
      message: "slsteam-moon / luatools-moon 已安装完成",
      output: truncateChars(combined, 800),
    };
  },

  slssteam: async ({ id, bytes, info }) => {
    const targetDir = path.join(requireHomeDir(), ".local/share/SLSsteam");
    await fsp.mkdir(targetDir, { recursive: true });
    const assetName = info.asset_name ?? "SLSsteam-asset";
    const lower = assetName.toLowerCase();
    let msg: string;
    if (lower.endsWith(".zip")) {
      msg = `已解压 ${await extractZipSafely(bytes, targetDir)} 个文件到 ${targetDir}`;
    } else if (lower.endsWith(".so")) {
      const soPath = path.join(targetDir, "SLSsteam.so");
      await backupExistingFile(soPath);
      await fsp.writeFile(soPath, bytes);
      msg = `已写入 ${soPath}`;
    } else if (lower.endsWith(".7z")) {
      const archivePath = path.join(targetDir, assetName);
      await fsp.writeFile(archivePath, bytes);
      try {
        const out = await runCommandAsync("7z", [
          "x",
          "-y",
          `-o${targetDir}`,
          archivePath,
        ]);
        if (out.code !== 0) throw new Error(out.stderr || "7z failed");
        msg = `已通过 7z 解压到 ${targetDir}`;
      } catch {
        throw AppError.backend(
          `下载了 .7z 压缩包但系统未安装 7z 工具或解压失败，请手动下载：${info.release_url ?? ""}`,
        );
      } finally {
        await fsp.unlink(archivePath).catch(() => {});
      }
    } else {
      const dest = path.join(targetDir, assetName);
      await fsp.writeFile(dest, bytes);
      msg = `已下载到 ${dest}`;
    }
    if (info.latest_version) {
      await writeVersionMarker(targetDir, info.latest_version);
    }
    return {
      backend_id: id,
      version: info.latest_version,
      message: msg,
      output: "",
    };
  },

  millennium: async ({ id, bytes, info, env, cfg }) => {
    if (process.platform === "linux") {
      const home = requireHomeDir();
      const combined = await runInstallScript(bytes, "millennium", cfg);
      if (info.latest_version) {
        const mlDir = path.join(home, ".local/share/millennium");
        if (await pathExists(mlDir)) {
          await writeVersionMarker(mlDir, info.latest_version);
        } else if (env.root_dir) {
          await writeVersionMarker(
            path.join(env.root_dir, "ext"),
            info.latest_version,
          );
        }
      }
      return {
        backend_id: id,
        version: info.latest_version,
        message: "Millennium 已安装完成",
        output: truncateChars(combined, 800),
      };
    }
    if (!isSteamEnvValid(env)) throw AppError.steamNotFound();
    const count = await extractZipSafely(bytes, env.root_dir);
    const extDir = path.join(env.root_dir, "ext");
    await fsp.mkdir(extDir, { recursive: true });
    if (info.latest_version) {
      await writeVersionMarker(extDir, info.latest_version);
    }
    return {
      backend_id: id,
      version: info.latest_version,
      message: `已解压 ${count} 个文件到 ${env.root_dir}`,
      output: "",
    };
  },
};

function isAutoInstallSupported(id: BackendId): boolean {
  if (id === "slsteam_moon" || id === "slssteam") {
    return process.platform === "linux";
  }
  if (id === "millennium") {
    return process.platform === "linux" || process.platform === "win32";
  }
  return false;
}

export async function installOrUpdateBackend(
  http: HttpClientPool,
  id: BackendId,
  env: SteamEnvironment,
  cfg: AppConfig,
  cachedInfo?: BackendUpdateInfo | null,
): Promise<BackendInstallResult> {
  if (!isAutoInstallSupported(id)) {
    throw AppError.backend(
      "当前系统暂不支持自动下载安装该后端，请按提示手动安装",
    );
  }
  const strategy = INSTALL_STRATEGIES[id];
  if (!strategy) throw AppError.backend("该后端暂不支持自动下载安装");

  const info =
    cachedInfo && !cachedInfo.error && cachedInfo.download_url
      ? cachedInfo
      : await checkBackendUpdate(http, id, env, cfg);
  if (info.error) throw AppError.backend(`检查上游版本失败: ${info.error}`);
  if (!info.download_url) {
    throw AppError.backend("未找到可自动下载的安装包");
  }

  const resp = await githubGet(http, info.download_url, cfg);
  if (!resp.ok) {
    await drainResponse(resp);
    throw AppError.backend(`下载失败: HTTP ${resp.status}`);
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.byteLength === 0) throw AppError.backend("下载的文件为空");

  return strategy({ id, bytes, info, env, cfg });
}
