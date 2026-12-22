import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { formatError } from "@shared/main/error.ts";
import { TtlLruCache } from "@shared/main/lru.ts";
import {
  APP_VERSION,
  drainResponse,
  githubGet,
  type HttpClientPool,
} from "@shared/main/net.ts";
import type {
  AppConfig,
  BackendId,
  BackendUpdateInfo,
  SteamEnvironment,
} from "@shared/types/index.ts";
import backendCatalog from "./backendCatalog.json";

export const MOON_INSTALL_SCRIPT_URL =
  backendCatalog.installScripts.slsteam_moon;
export const MILLENNIUM_LINUX_SCRIPT_URL =
  backendCatalog.installScripts.millennium_linux;
const UPSTREAM_REPOS: Partial<Record<BackendId, string>> =
  backendCatalog.upstreamRepos;
const VERSION_MARKER_FILES: readonly string[] =
  backendCatalog.versionMarkerFiles;

export const createUpdateCache = () =>
  new TtlLruCache<BackendId, BackendUpdateInfo>({ max: 16, ttl: 600_000 });

export const upstreamRepoFor = (backendId: BackendId) =>
  UPSTREAM_REPOS[backendId] ?? null;

export function truncateText(text: string, maxChars: number): string {
  const chars = [...text];
  return chars.length <= maxChars
    ? text
    : `${chars.slice(0, maxChars).join("")}…`;
}

const stripVersionPrefix = (raw: string) =>
  raw.trim().replace(/^v/i, "").trim();

interface ParsedSemver {
  major: number;
  minor: number;
  patch: number;
  prerelease: (number | string)[];
}

const SEMVER_EXACT_RE =
  /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/;
const SEMVER_COERCE_RE = /(\d+)(?:\.(\d+))?(?:\.(\d+))?(?:-([0-9A-Za-z.-]+))?/;

function parsePrerelease(raw?: string): (number | string)[] {
  if (!raw) return [];
  return raw
    .split(".")
    .filter(Boolean)
    .map((part) => (/^\d+$/.test(part) ? Number(part) : part));
}

function parseSemver(raw: string): ParsedSemver | null {
  if (!raw) return null;
  const match = SEMVER_EXACT_RE.exec(raw) ?? SEMVER_COERCE_RE.exec(raw);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: match[2] ? Number(match[2]) : 0,
    patch: match[3] ? Number(match[3]) : 0,
    prerelease: parsePrerelease(match[4]),
  };
}

function compareSemver(a: ParsedSemver, b: ParsedSemver): number {
  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;
  const aPre = a.prerelease;
  const bPre = b.prerelease;
  if (!aPre.length && !bPre.length) return 0;
  if (!aPre.length) return 1;
  if (!bPre.length) return -1;
  const len = Math.min(aPre.length, bPre.length);
  for (let i = 0; i < len; i++) {
    const x = aPre[i];
    const y = bPre[i];
    if (x === y) continue;
    const xNum = typeof x === "number";
    const yNum = typeof y === "number";
    if (xNum && yNum) return x > y ? 1 : -1;
    if (xNum !== yNum) return xNum ? -1 : 1;
    return x > y ? 1 : -1;
  }
  return aPre.length === bPre.length ? 0 : aPre.length > bPre.length ? 1 : -1;
}

export function isNewerVersion(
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
    ? compareSemver(latestSemver, localSemver) === 1
    : localNorm !== latestNorm;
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
