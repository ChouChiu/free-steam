import {
  drainResponse,
  fetchWithGithubFallback,
  type HttpClientPool,
} from "@shared/main/net.ts";
import type { AppConfig } from "@shared/types/index.ts";

const APP_ACCESS_TOKEN_URLS = [
  "https://cdn.jsdelivr.net/gh/SteamAutoCracks/ManifestHub@main/appaccesstokens.json",
  "https://cdn.jsdelivr.net/gh/onlydead512/ManifestHub3@main/archive/appaccesstokens.json",
] as const;

const TOKEN_CACHE_TTL_MS = 86_400_000;
const TOKEN_FETCH_TIMEOUT_MS = 8_000;

interface TokenCacheEntry {
  tokens: Map<number, string>;
  fetchedAt: number;
}

let tokenCache: TokenCacheEntry | null = null;
let tokenInFlight: Promise<Map<number, string>> | null = null;

export function clearAppAccessTokenCache(): void {
  tokenCache = null;
  tokenInFlight = null;
}

export function parseAppAccessTokens(raw: unknown): Map<number, string> {
  const result = new Map<number, string>();
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return result;
  for (const [appIdStr, value] of Object.entries(
    raw as Record<string, unknown>,
  )) {
    if (!/^\d+$/.test(appIdStr)) continue;
    const token =
      typeof value === "string"
        ? value.trim()
        : typeof value === "number" && Number.isFinite(value)
          ? String(Math.trunc(value))
          : "";
    if (/^\d+$/.test(token) && token !== "0") {
      result.set(Number(appIdStr), token);
    }
  }
  return result;
}

async function loadAppAccessTokens(
  http: HttpClientPool,
  config: AppConfig,
  signal?: AbortSignal,
): Promise<Map<number, string>> {
  if (tokenCache && Date.now() - tokenCache.fetchedAt < TOKEN_CACHE_TTL_MS) {
    return tokenCache.tokens;
  }
  if (tokenInFlight) return tokenInFlight;

  const task = (async () => {
    for (const url of APP_ACCESS_TOKEN_URLS) {
      try {
        const response = await fetchWithGithubFallback(http, url, config, {
          signal,
          timeoutMs: TOKEN_FETCH_TIMEOUT_MS,
        });
        if (!response.ok) {
          await drainResponse(response);
          continue;
        }
        const parsed = parseAppAccessTokens(await response.json());
        if (parsed.size) {
          tokenCache = { tokens: parsed, fetchedAt: Date.now() };
          return parsed;
        }
      } catch {
        if (signal?.aborted) break;
      }
    }
    return tokenCache?.tokens ?? new Map<number, string>();
  })().finally(() => {
    tokenInFlight = null;
  });

  tokenInFlight = task;
  return task;
}

export async function resolveAppAccessTokens(
  http: HttpClientPool,
  config: AppConfig,
  appIds: number[],
  signal?: AbortSignal,
): Promise<[number, string][]> {
  const uniqueIds = [...new Set(appIds.filter((id) => id > 0))];
  if (!uniqueIds.length) return [];
  const tokenMap = await loadAppAccessTokens(http, config, signal);
  const resolved: [number, string][] = [];
  for (const appId of uniqueIds) {
    const token = tokenMap.get(appId);
    if (token) resolved.push([appId, token]);
  }
  return resolved;
}
