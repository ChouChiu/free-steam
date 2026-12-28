import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { unzipAsync } from "@shared/main/archive.ts";
import { AppError, formatError } from "@shared/main/error.ts";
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
import { checkBackendUpdate, truncateText } from "./versionCheck.ts";

const execFileAsync = promisify(execFile);

const pathExists = (targetPath: string) =>
  fsp.access(targetPath).then(
    () => true,
    () => false,
  );

async function writeVersionMarker(dir: string, version: string): Promise<void> {
  if (await pathExists(dir)) {
    await fsp
      .writeFile(path.join(dir, ".freesteam-version"), version.trim())
      .catch(() => undefined);
  }
}

async function backupExistingFile(filePath: string): Promise<void> {
  if (await pathExists(filePath)) {
    await fsp.copyFile(filePath, `${filePath}.bak`).catch(() => undefined);
  }
}

function requireHomeDir(): string {
  const homeDir = process.env.HOME || os.homedir();
  if (!homeDir) throw AppError.backend("HOME environment variable is not set");
  return homeDir;
}

async function runCommandCapture(
  command: string,
  args: string[],
  env?: NodeJS.ProcessEnv,
): Promise<string> {
  const { stdout, stderr } = await execFileAsync(command, args, {
    env: env ?? process.env,
    timeout: 60_000,
    maxBuffer: 256 * 1024,
    encoding: "utf8",
    windowsHide: true,
  });
  return [stdout.trim(), stderr.trim()].filter(Boolean).join("\n");
}

async function runInstallScript(
  scriptBytes: Uint8Array,
  prefix: string,
  config: AppConfig,
): Promise<string> {
  const tempScriptPath = path.join(
    os.tmpdir(),
    `freesteam-${prefix}-${crypto.randomUUID()}.sh`,
  );
  await fsp.writeFile(tempScriptPath, scriptBytes);
  const proxyUrl = config.proxy_url?.trim();
  const childEnv = proxyUrl
    ? {
        ...process.env,
        HTTP_PROXY: proxyUrl,
        HTTPS_PROXY: proxyUrl,
        http_proxy: proxyUrl,
        https_proxy: proxyUrl,
      }
    : process.env;

  try {
    return await runCommandCapture("bash", [tempScriptPath], childEnv);
  } catch (err) {
    const execErr = err as {
      code?: number;
      stdout?: string;
      stderr?: string;
    };
    const combinedOutput = [execErr.stdout?.trim(), execErr.stderr?.trim()]
      .filter(Boolean)
      .join("\n");
    throw AppError.backend(
      typeof execErr.code === "number"
        ? `安装脚本退出码 ${execErr.code}: ${truncateText(combinedOutput, 500)}`
        : `执行安装脚本失败: ${formatError(err)}`,
    );
  } finally {
    await fsp.unlink(tempScriptPath).catch(() => undefined);
  }
}

async function extractZipSafely(
  zipBytes: Uint8Array,
  destinationDir: string,
): Promise<number> {
  await fsp.mkdir(destinationDir, { recursive: true });
  const entries = await unzipAsync(zipBytes).catch((error) => {
    throw AppError.backend(`Invalid ZIP archive: ${formatError(error)}`);
  });

  let filesExtracted = 0;
  for (const [rawEntryName, content] of Object.entries(entries)) {
    const normalizedRel = path.posix.normalize(
      rawEntryName.replace(/\\/g, "/"),
    );
    if (
      !normalizedRel ||
      normalizedRel === "." ||
      normalizedRel.startsWith("/") ||
      normalizedRel.startsWith("../") ||
      normalizedRel.includes("/../")
    ) {
      continue;
    }
    const targetPath = path.join(destinationDir, normalizedRel);
    if (rawEntryName.endsWith("/")) {
      await fsp.mkdir(targetPath, { recursive: true });
      continue;
    }
    await fsp.mkdir(path.dirname(targetPath), { recursive: true });
    if (path.basename(targetPath) === "SLSsteam.so") {
      await backupExistingFile(targetPath);
    }
    await fsp.writeFile(targetPath, content);
    filesExtracted++;
  }
  return filesExtracted;
}

function canAutoInstallOnCurrentPlatform(backendId: BackendId): boolean {
  if (backendId === "slsteam_moon" || backendId === "slssteam") {
    return process.platform === "linux";
  }
  if (backendId === "millennium") {
    return process.platform === "linux" || process.platform === "win32";
  }
  return false;
}

async function installSlsSteamAsset(
  payloadBytes: Uint8Array,
  info: BackendUpdateInfo,
): Promise<BackendInstallResult> {
  const targetDir = path.join(requireHomeDir(), ".local/share/SLSsteam");
  await fsp.mkdir(targetDir, { recursive: true });
  const assetName = info.asset_name ?? "SLSsteam-asset";
  const lowerName = assetName.toLowerCase();
  let message: string;

  if (lowerName.endsWith(".zip")) {
    const count = await extractZipSafely(payloadBytes, targetDir);
    message = `已解压 ${count} 个文件到 ${targetDir}`;
  } else if (lowerName.endsWith(".so")) {
    const soPath = path.join(targetDir, "SLSsteam.so");
    await backupExistingFile(soPath);
    await fsp.writeFile(soPath, payloadBytes);
    message = `已写入 ${soPath}`;
  } else if (lowerName.endsWith(".7z")) {
    const archivePath = path.join(targetDir, assetName);
    await fsp.writeFile(archivePath, payloadBytes);
    try {
      await runCommandCapture("7z", ["x", "-y", `-o${targetDir}`, archivePath]);
      message = `已通过 7z 解压到 ${targetDir}`;
    } catch {
      throw AppError.backend(
        `下载了 .7z 压缩包但系统未安装 7z 工具或解压失败，请手动下载：${info.release_url ?? ""}`,
      );
    } finally {
      await fsp.unlink(archivePath).catch(() => undefined);
    }
  } else {
    const destinationPath = path.join(targetDir, assetName);
    await fsp.writeFile(destinationPath, payloadBytes);
    message = `已下载到 ${destinationPath}`;
  }

  if (info.latest_version) {
    await writeVersionMarker(targetDir, info.latest_version);
  }
  return {
    backend_id: "slssteam",
    version: info.latest_version,
    message,
    output: "",
  };
}

export async function installOrUpdateBackend(
  http: HttpClientPool,
  backendId: BackendId,
  env: SteamEnvironment,
  config: AppConfig,
  cachedUpdate?: BackendUpdateInfo | null,
): Promise<BackendInstallResult> {
  if (!canAutoInstallOnCurrentPlatform(backendId)) {
    throw AppError.backend(
      "当前系统暂不支持自动下载安装该后端，请按提示手动安装",
    );
  }

  const info =
    cachedUpdate && !cachedUpdate.error && cachedUpdate.download_url
      ? cachedUpdate
      : await checkBackendUpdate(http, backendId, env, config);
  if (info.error) throw AppError.backend(`检查上游版本失败: ${info.error}`);
  if (!info.download_url) throw AppError.backend("未找到可自动下载的安装包");

  const response = await githubGet(http, info.download_url, config);
  if (!response.ok) {
    await drainResponse(response);
    throw AppError.backend(`下载失败: HTTP ${response.status}`);
  }
  const payloadBytes = new Uint8Array(await response.arrayBuffer());
  if (!payloadBytes.byteLength) throw AppError.backend("下载的文件为空");

  if (
    backendId === "slsteam_moon" ||
    (backendId === "millennium" && process.platform === "linux")
  ) {
    const homeDir = requireHomeDir();
    const isMoon = backendId === "slsteam_moon";
    const output = await runInstallScript(
      payloadBytes,
      isMoon ? "luatools-moon" : "millennium",
      config,
    );
    if (info.latest_version) {
      const markerDirs = isMoon
        ? [
            path.join(homeDir, ".local/share/Lumen"),
            path.join(homeDir, ".local/share/SLSsteam"),
          ]
        : [
            (await pathExists(path.join(homeDir, ".local/share/millennium")))
              ? path.join(homeDir, ".local/share/millennium")
              : path.join(env.root_dir, "ext"),
          ];
      await Promise.all(
        markerDirs.map((dir) =>
          writeVersionMarker(dir, info.latest_version ?? ""),
        ),
      );
    }
    return {
      backend_id: backendId,
      version: info.latest_version,
      message: isMoon
        ? "slsteam-moon / luatools-moon 已安装完成"
        : "Millennium 已安装完成",
      output: truncateText(output, 800),
    };
  }

  if (backendId === "slssteam") {
    return installSlsSteamAsset(payloadBytes, info);
  }

  if (!isSteamEnvValid(env)) throw AppError.steamNotFound();
  const extractedCount = await extractZipSafely(payloadBytes, env.root_dir);
  const extDir = path.join(env.root_dir, "ext");
  await fsp.mkdir(extDir, { recursive: true });
  if (info.latest_version) {
    await writeVersionMarker(extDir, info.latest_version);
  }
  return {
    backend_id: backendId,
    version: info.latest_version,
    message: `已解压 ${extractedCount} 个文件到 ${env.root_dir}`,
    output: "",
  };
}
