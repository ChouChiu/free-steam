import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { unzipAsync } from "@shared/main/archive.ts";
import { AppError, formatError } from "@shared/main/error.ts";
import {
  APP_VERSION,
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
import { LRUCache } from "lru-cache";
import semver from "semver";
import backendCatalog from "./backendCatalog.json";

const execFileAsync = promisify(execFile);

const MOON_INSTALL_SCRIPT_URL = backendCatalog.installScripts.slsteam_moon;
const MILLENNIUM_LINUX_SCRIPT_URL =
  backendCatalog.installScripts.millennium_linux;
const UPSTREAM_REPOS: Partial<Record<BackendId, string>> =
  backendCatalog.upstreamRepos;
const VERSION_MARKER_FILES: readonly string[] =
  backendCatalog.versionMarkerFiles;

export const createUpdateCache = () =>
  new LRUCache<BackendId, BackendUpdateInfo>({ max: 16, ttl: 600_000 });

export const upstreamRepoFor = (backendId: BackendId) =>
  UPSTREAM_REPOS[backendId] ?? null;

const stripVersionPrefix = (raw: string) =>
  raw.trim().replace(/^v/i, "").trim();

const parseSemver = (raw: string) =>
  raw
    ? (semver.parse(raw) ?? semver.coerce(raw, { includePrerelease: true }))
    : null;

function isNewerVersion(
  localVersion: string | null,
  latestVersion: string | null,
): boolean {
  if (!localVersion || !latestVersion) return false;
  const localNorm = stripVersionPrefix(localVersion);
  const latestNorm = stripVersionPrefix(latestVersion);
  if (!localNorm || !latestNorm) return false;
  if (localNorm.startsWith("local (")) return true;

  const latestSemver = parseSemver(latestNorm);
  const localSemver = parseSemver(localNorm);
  return latestSemver && localSemver
    ? semver.compare(latestSemver, localSemver) === 1
    : localNorm !== latestNorm;
}

function truncateText(text: string, maxChars: number): string {
  const chars = [...text];
  return chars.length <= maxChars
    ? text
    : `${chars.slice(0, maxChars).join("")}…`;
}

function readFirstVersionMarker(
  dirs: string[],
  filenames: readonly string[],
): string | null {
  for (const dir of dirs) {
    for (const filename of filenames) {
      try {
        const line = fs
          .readFileSync(path.join(dir, filename), "utf8")
          .split(/\r?\n/, 1)[0]
          ?.trim();
        if (line) return line;
      } catch {}
    }
  }
  return null;
}

function formatMtimeVersion(filePath: string | null): string | null {
  try {
    return filePath
      ? `local (${fs.statSync(filePath).mtime.toISOString().slice(0, 10)})`
      : null;
  } catch {
    return null;
  }
}

export function detectLocalVersion(
  backendId: BackendId,
  env: SteamEnvironment,
  _config: AppConfig,
): string | null {
  if (backendId === "manual_export") return `v${APP_VERSION}`;
  if (backendId === "slsteam_moon") {
    const dirs = [env.lumen_dir, env.slssteam_dir].filter((d): d is string =>
      Boolean(d),
    );
    return (
      readFirstVersionMarker(dirs, [
        ...VERSION_MARKER_FILES,
        "luatools/version.txt",
      ]) ??
      formatMtimeVersion(env.slssteam_so) ??
      formatMtimeVersion(env.lumen_dir)
    );
  }
  if (backendId === "slssteam") {
    return (
      readFirstVersionMarker(
        env.slssteam_dir ? [env.slssteam_dir] : [],
        VERSION_MARKER_FILES,
      ) ?? formatMtimeVersion(env.slssteam_so)
    );
  }
  if (backendId === "millennium") {
    const homeDir = process.env.HOME || os.homedir();
    const dirs = [
      homeDir ? path.join(homeDir, ".local/share/millennium") : null,
      env.root_dir ? path.join(env.root_dir, "ext") : null,
      env.millennium_plugins_dir,
    ].filter((dir): dir is string => Boolean(dir && fs.existsSync(dir)));
    return readFirstVersionMarker(dirs, VERSION_MARKER_FILES);
  }
  return null;
}

interface ReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

function pickReleaseAsset(
  assets: ReleaseAsset[],
  preferredExtensions: string[],
  zipKeyword?: string,
): { name: string; downloadUrl: string } | null {
  const validAssets = assets.filter((asset): asset is Required<ReleaseAsset> =>
    Boolean(asset.name && asset.browser_download_url),
  );
  const keywordMatch = zipKeyword
    ? validAssets.find(
        (asset) =>
          asset.name.toLowerCase().includes(zipKeyword) &&
          asset.name.toLowerCase().endsWith(".zip"),
      )
    : undefined;
  const extMatch = preferredExtensions
    .map((ext) =>
      validAssets.find((asset) => asset.name.toLowerCase().endsWith(ext)),
    )
    .find(Boolean);
  const chosen = keywordMatch ?? extMatch ?? validAssets[0];
  return chosen
    ? { name: chosen.name, downloadUrl: chosen.browser_download_url }
    : null;
}

function assignDownloadTarget(
  info: BackendUpdateInfo,
  backendId: BackendId,
  assets: ReleaseAsset[],
): void {
  const isLinux = process.platform === "linux";
  if (backendId === "slsteam_moon") {
    info.download_url = MOON_INSTALL_SCRIPT_URL;
    info.asset_name = "install.sh";
    info.can_auto_install = isLinux;
    return;
  }
  if (backendId === "slssteam") {
    const picked = pickReleaseAsset(assets, [".zip", ".so", ".7z", ".tar.gz"]);
    if (picked) {
      info.asset_name = picked.name;
      info.download_url = picked.downloadUrl;
      info.can_auto_install = isLinux;
    }
    return;
  }
  if (backendId === "millennium") {
    if (isLinux) {
      info.download_url = MILLENNIUM_LINUX_SCRIPT_URL;
      info.asset_name = "install.sh";
      info.can_auto_install = true;
    } else if (process.platform === "win32") {
      const picked = pickReleaseAsset(assets, [".zip"], "windows");
      if (picked) {
        info.asset_name = picked.name;
        info.download_url = picked.downloadUrl;
        info.can_auto_install = true;
      }
    }
  }
}

export async function checkBackendUpdate(
  http: HttpClientPool,
  backendId: BackendId,
  env: SteamEnvironment,
  config: AppConfig,
): Promise<BackendUpdateInfo> {
  const info: BackendUpdateInfo = {
    backend_id: backendId,
    local_version: detectLocalVersion(backendId, env, config),
    latest_version: null,
    has_update: false,
    release_url: null,
    download_url: null,
    asset_name: null,
    published_at: null,
    release_notes: null,
    can_auto_install: false,
    error: null,
  };
  const repo = upstreamRepoFor(backendId);
  if (!repo) return info;

  try {
    const releaseRes = await githubGet(
      http,
      `https://api.github.com/repos/${repo}/releases/latest`,
      config,
    );

    if (releaseRes.ok) {
      const release = (await releaseRes.json()) as {
        tag_name?: string;
        html_url?: string;
        published_at?: string;
        body?: string;
        assets?: ReleaseAsset[];
      };
      info.latest_version = release.tag_name ?? null;
      info.release_url = release.html_url ?? null;
      info.published_at = release.published_at?.slice(0, 10) ?? null;
      info.release_notes = release.body
        ? truncateText(release.body.trim(), 400)
        : null;
      assignDownloadTarget(
        info,
        backendId,
        Array.isArray(release.assets) ? release.assets : [],
      );
      info.has_update = isNewerVersion(info.local_version, info.latest_version);
      return info;
    }

    await drainResponse(releaseRes);
    if (!(backendId === "slsteam_moon" && releaseRes.status === 404)) {
      info.error = `GitHub HTTP ${releaseRes.status}`;
      return info;
    }

    // slsteam-moon tracks main commits when no tagged GitHub Release exists.
    const commitRes = await githubGet(
      http,
      `https://api.github.com/repos/${repo}/commits/main`,
      config,
    );
    if (!commitRes.ok) {
      await drainResponse(commitRes);
      info.error = `GitHub HTTP ${commitRes.status}`;
      return info;
    }
    const commit = (await commitRes.json()) as {
      sha?: string;
      html_url?: string;
      commit?: { committer?: { date?: string }; message?: string };
    };
    const firstLine =
      commit.commit?.message?.split(/\r?\n/, 1)[0]?.trim() ?? "";
    info.latest_version = commit.sha?.slice(0, 7) ?? null;
    info.release_url = commit.html_url ?? null;
    info.published_at = commit.commit?.committer?.date?.slice(0, 10) ?? null;
    info.release_notes = firstLine ? truncateText(firstLine, 240) : null;
    info.download_url = MOON_INSTALL_SCRIPT_URL;
    info.asset_name = "install.sh";
    info.can_auto_install = process.platform === "linux";
    info.has_update = isNewerVersion(info.local_version, info.latest_version);
  } catch (error) {
    info.error = formatError(error);
  }
  return info;
}

const pathExists = (targetPath: string) =>
  fsp.access(targetPath).then(
    () => true,
    () => false,
  );

async function writeVersionMarker(dir: string, version: string): Promise<void> {
  if (await pathExists(dir)) {
    await fsp
      .writeFile(path.join(dir, ".freesteam-version"), version.trim())
      .catch(() => {});
  }
}

async function backupExistingFile(filePath: string): Promise<void> {
  if (await pathExists(filePath)) {
    await fsp.copyFile(filePath, `${filePath}.bak`).catch(() => {});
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
    await fsp.unlink(tempScriptPath).catch(() => {});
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
      await fsp.unlink(archivePath).catch(() => {});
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

  // Windows Millennium ZIP installation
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
