import { unzipAsync } from "@shared/main/archive.ts";
import { AppError } from "@shared/main/error.ts";
import {
  drainResponse,
  fetchWithGithubFallback,
  type HttpClientPool,
} from "@shared/main/net.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import { buildSourceHeaders } from "./httpApi.ts";

const CDN_DIRECTORY_TTL_MS = 600_000;
const CDN_REQUEST_CODE_TIMEOUT_MS = 10_000;
const CDN_MANIFEST_TIMEOUT_MS = 45_000;
const CDN_USER_AGENT = "Valve/Steam HTTP Client 1.0";
const MAX_CDN_HOST_ATTEMPTS = 3;
const FALLBACK_CDN_HOSTS = [
  "cache2-hkg1.steamcontent.com",
  "cache1-sgp1.steamcontent.com",
  "cache1-fra1.steamcontent.com",
  "cache1-iad1.steamcontent.com",
];
const MANIFEST_MAGIC = [0xd0, 0x17, 0xf6, 0x71] as const;

interface CdnDirectoryCacheEntry {
  hosts: string[];
  fetchedAt: number;
}

const directoryCache = new Map<string, CdnDirectoryCacheEntry>();
const directoryInFlight = new Map<string, Promise<string[]>>();

export function clearSteamCdnCaches(): void {
  directoryCache.clear();
  directoryInFlight.clear();
}

export function isSteamManifestBytes(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === MANIFEST_MAGIC[0] &&
    bytes[1] === MANIFEST_MAGIC[1] &&
    bytes[2] === MANIFEST_MAGIC[2] &&
    bytes[3] === MANIFEST_MAGIC[3]
  );
}

export function parseSteamCdnServers(payload: unknown): string[] {
  if (!payload || typeof payload !== "object") return [];
  const response = (payload as { response?: unknown }).response;
  if (!response || typeof response !== "object") return [];
  const servers = (response as { servers?: unknown }).servers;
  if (!Array.isArray(servers)) return [];
  const ranked: { host: string; load: number; order: number }[] = [];
  const seen = new Set<string>();
  servers.forEach((server, order) => {
    if (!server || typeof server !== "object") return;
    const entry = server as Record<string, unknown>;
    const rawHost =
      typeof entry.host === "string"
        ? entry.host
        : typeof entry.vhost === "string"
          ? entry.vhost
          : "";
    const host = rawHost
      .trim()
      .replace(/^https?:\/\//i, "")
      .replace(/\/+$/, "");
    if (!host || seen.has(host.toLowerCase())) return;
    if (entry.https_support === "none") return;
    seen.add(host.toLowerCase());
    const rawLoad = entry.weighted_load ?? entry.load;
    ranked.push({
      host,
      load:
        typeof rawLoad === "number" && Number.isFinite(rawLoad)
          ? rawLoad
          : Number.MAX_SAFE_INTEGER,
      order,
    });
  });
  ranked.sort((a, b) => a.load - b.load || a.order - b.order);
  return ranked.map((item) => item.host);
}

export function parseSteamRequestCode(
  body: string,
  mode: "plain" | "steamrun-json",
): string | null {
  let candidate: unknown = body.trim();
  if (mode === "steamrun-json") {
    try {
      candidate = (JSON.parse(body) as { content?: unknown }).content;
    } catch {
      return null;
    }
  }
  const text =
    typeof candidate === "number" && Number.isSafeInteger(candidate)
      ? String(candidate)
      : typeof candidate === "string"
        ? candidate.trim()
        : "";
  return /^\d{1,20}$/.test(text) ? text : null;
}

export async function extractSteamCdnManifest(
  bytes: Uint8Array,
): Promise<Uint8Array> {
  if (isSteamManifestBytes(bytes)) return bytes;
  if (bytes.byteLength >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const entries = await unzipAsync(bytes);
    const files = Object.entries(entries).filter(
      ([name]) => !name.endsWith("/"),
    );
    const preferred = files.find(([name]) => name === "z") ?? files[0];
    if (preferred && isSteamManifestBytes(preferred[1])) {
      return preferred[1];
    }
  }
  throw AppError.source("Invalid Steam CDN manifest payload");
}

async function discoverCdnHosts(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
  signal?: AbortSignal,
): Promise<string[]> {
  const directoryUrl = source.repo_or_url.trim();
  const cached = directoryCache.get(directoryUrl);
  if (cached && Date.now() - cached.fetchedAt < CDN_DIRECTORY_TTL_MS) {
    return cached.hosts;
  }
  const existing = directoryInFlight.get(directoryUrl);
  if (existing) return existing;
  const task = (async () => {
    try {
      const response = await fetchWithGithubFallback(
        http,
        directoryUrl,
        config,
        {
          headers: buildSourceHeaders(source),
          signal,
          timeoutMs: CDN_REQUEST_CODE_TIMEOUT_MS,
        },
      );
      if (!response.ok) {
        await drainResponse(response);
        throw AppError.source(
          `[${source.name}] CDN directory HTTP ${response.status}`,
        );
      }
      const hosts = parseSteamCdnServers(await response.json());
      if (!hosts.length) {
        throw AppError.source(
          `[${source.name}] CDN directory returned no servers`,
        );
      }
      directoryCache.set(directoryUrl, { hosts, fetchedAt: Date.now() });
      return hosts;
    } catch (error) {
      if (cached) return cached.hosts;
      if (error instanceof AppError && signal?.aborted) throw error;
      return FALLBACK_CDN_HOSTS;
    }
  })().finally(() => directoryInFlight.delete(directoryUrl));
  directoryInFlight.set(directoryUrl, task);
  return task;
}

interface RequestCodeProvider {
  id: string;
  buildUrl: (appId: number, depotId: number, manifestId: string) => string;
  mode: "plain" | "steamrun-json";
}

const REQUEST_CODE_PROVIDERS: readonly RequestCodeProvider[] = [
  {
    id: "wudrm-https",
    buildUrl: (_appId, _depotId, manifestId) =>
      `https://gmrc.wudrm.com/manifest/${manifestId}`,
    mode: "plain",
  },
  {
    id: "wudrm-http",
    buildUrl: (_appId, _depotId, manifestId) =>
      `http://gmrc.wudrm.com/manifest/${manifestId}`,
    mode: "plain",
  },
  {
    id: "opensteamtool",
    buildUrl: (appId, depotId, manifestId) =>
      `https://manifest.opensteamtool.com/${appId}/${depotId}/${manifestId}`,
    mode: "plain",
  },
  {
    id: "steamrun",
    buildUrl: (_appId, _depotId, manifestId) =>
      `https://manifest.steam.run/api/manifest/${manifestId}`,
    mode: "steamrun-json",
  },
];

async function fetchRequestCode(
  http: HttpClientPool,
  provider: RequestCodeProvider,
  config: AppConfig,
  appId: number,
  depotId: number,
  manifestId: string,
  signal?: AbortSignal,
): Promise<string | null> {
  try {
    const response = await http.request(
      provider.buildUrl(appId, depotId, manifestId),
      config,
      {
        headers: {
          Accept: "application/json, text/plain, */*",
          "User-Agent":
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        },
        signal,
        timeoutMs: CDN_REQUEST_CODE_TIMEOUT_MS,
      },
    );
    if (!response.ok) {
      await drainResponse(response);
      return null;
    }
    return parseSteamRequestCode(await response.text(), provider.mode);
  } catch {
    return null;
  }
}

export async function fetchManifestViaSteamCdn(
  http: HttpClientPool,
  config: AppConfig,
  source: SourceConfig,
  appId: number,
  depotId: number,
  manifestId: string,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  const hosts = await discoverCdnHosts(http, source, config, signal);
  let lastError = "no request code provider succeeded";
  for (const provider of REQUEST_CODE_PROVIDERS) {
    const requestCode = await fetchRequestCode(
      http,
      provider,
      config,
      appId,
      depotId,
      manifestId,
      signal,
    );
    if (!requestCode) continue;
    for (const host of hosts.slice(0, MAX_CDN_HOST_ATTEMPTS)) {
      try {
        const response = await http.request(
          `https://${host}/depot/${depotId}/manifest/${manifestId}/5/${requestCode}`,
          config,
          {
            headers: {
              "User-Agent": CDN_USER_AGENT,
              Accept: "*/*",
            },
            signal,
            timeoutMs: CDN_MANIFEST_TIMEOUT_MS,
          },
        );
        if (!response.ok) {
          await drainResponse(response);
          lastError = `HTTP ${response.status} from ${host} (${provider.id})`;
          if (
            response.status === 401 ||
            response.status === 403 ||
            response.status === 404
          ) {
            break;
          }
          continue;
        }
        return await extractSteamCdnManifest(
          new Uint8Array(await response.arrayBuffer()),
        );
      } catch (error) {
        lastError =
          error instanceof Error ? error.message : `failed on ${host}`;
      }
    }
  }
  throw AppError.source(
    `[${source.name}] Steam CDN failed for ${depotId}_${manifestId}: ${lastError}`,
  );
}
