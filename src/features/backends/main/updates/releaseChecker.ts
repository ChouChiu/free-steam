import { formatError } from "@shared/main/error.ts";
import {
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
import { detectLocalVersion, hasNewerVersion } from "./version.ts";

interface GithubAsset {
  name?: string;
  browser_download_url?: string;
}

export function upstreamRepoFor(id: BackendId): string | null {
  switch (id) {
    case "slsteam_moon":
      return "swwayps/luatools-moon";
    case "slssteam":
      return "AceSLS/SLSsteam";
    case "millennium":
      return "SteamClientHomebrew/Millennium";
    case "lua_plugin":
    case "greenluma":
    case "manual_export":
      return null;
  }
}

export function truncateChars(text: string, max: number): string {
  if (text.length <= max) return text;
  const chars = Array.from(text);
  return chars.length <= max ? text : `${chars.slice(0, max).join("")}…`;
}

function pickAssetByExts(
  assets: GithubAsset[],
  preferredExts: string[],
): [string, string] | null {
  for (const ext of preferredExts) {
    for (const asset of assets) {
      if (
        asset.name &&
        asset.browser_download_url &&
        asset.name.toLowerCase().endsWith(ext)
      ) {
        return [asset.name, asset.browser_download_url];
      }
    }
  }
  const first = assets[0];
  return first?.name && first.browser_download_url
    ? [first.name, first.browser_download_url]
    : null;
}

function pickAssetContaining(
  assets: GithubAsset[],
  needle: string,
): [string, string] | null {
  for (const asset of assets) {
    if (
      asset.name &&
      asset.browser_download_url &&
      asset.name.toLowerCase().includes(needle) &&
      asset.name.toLowerCase().endsWith(".zip")
    ) {
      return [asset.name, asset.browser_download_url];
    }
  }
  return pickAssetByExts(assets, [".zip"]);
}

export async function checkBackendUpdate(
  http: HttpClientPool,
  id: BackendId,
  env: SteamEnvironment,
  cfg: AppConfig,
): Promise<BackendUpdateInfo> {
  const info: BackendUpdateInfo = {
    backend_id: id,
    local_version: detectLocalVersion(id, env, cfg),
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
  const repo = upstreamRepoFor(id);
  if (!repo) return info;

  const isLinux = process.platform === "linux";
  const isWin = process.platform === "win32";

  try {
    const resp = await githubGet(
      http,
      `https://api.github.com/repos/${repo}/releases/latest`,
      cfg,
    );
    if (resp.ok) {
      const json = (await resp.json()) as {
        tag_name?: string;
        html_url?: string;
        published_at?: string;
        body?: string;
        assets?: GithubAsset[];
      };
      info.latest_version = json.tag_name ?? null;
      info.release_url = json.html_url ?? null;
      info.published_at = json.published_at?.slice(0, 10) ?? null;
      info.release_notes = json.body
        ? truncateChars(json.body.trim(), 400)
        : null;

      const assets = Array.isArray(json.assets) ? json.assets : [];
      if (id === "slsteam_moon") {
        info.download_url =
          "https://raw.githubusercontent.com/swwayps/luatools-moon/main/install.sh";
        info.asset_name = "install.sh";
        info.can_auto_install = isLinux;
      } else if (id === "slssteam") {
        const picked = pickAssetByExts(assets, [
          ".zip",
          ".so",
          ".7z",
          ".tar.gz",
        ]);
        if (picked) {
          [info.asset_name, info.download_url] = picked;
          info.can_auto_install = isLinux;
        }
      } else if (id === "millennium") {
        if (isLinux) {
          info.download_url = "https://steambrew.app/install.sh";
          info.asset_name = "install.sh";
          info.can_auto_install = true;
        } else if (isWin) {
          const picked = pickAssetContaining(assets, "windows");
          if (picked) {
            [info.asset_name, info.download_url] = picked;
            info.can_auto_install = true;
          }
        }
      }

      info.has_update = hasNewerVersion(
        info.local_version,
        info.latest_version,
      );
      return info;
    }

    await drainResponse(resp);
    if (!(id === "slsteam_moon" && resp.status === 404)) {
      info.error = `GitHub HTTP ${resp.status}`;
      return info;
    }
  } catch (err) {
    info.error = formatError(err);
    return info;
  }

  try {
    const resp = await githubGet(
      http,
      `https://api.github.com/repos/${repo}/commits/main`,
      cfg,
    );
    if (!resp.ok) {
      await drainResponse(resp);
      info.error = `GitHub HTTP ${resp.status}`;
      return info;
    }
    const json = (await resp.json()) as {
      sha?: string;
      html_url?: string;
      commit?: { committer?: { date?: string }; message?: string };
    };
    info.latest_version = json.sha ? json.sha.slice(0, 7) : null;
    info.release_url = json.html_url ?? null;
    info.published_at = json.commit?.committer?.date?.slice(0, 10) ?? null;
    const firstLine = json.commit?.message?.split(/\r?\n/, 1)[0]?.trim() ?? "";
    info.release_notes = firstLine ? truncateChars(firstLine, 240) : null;
    info.download_url =
      "https://raw.githubusercontent.com/swwayps/luatools-moon/main/install.sh";
    info.asset_name = "install.sh";
    info.can_auto_install = isLinux;
    info.has_update = hasNewerVersion(info.local_version, info.latest_version);
  } catch (err) {
    info.error = formatError(err);
  }

  return info;
}
