import type { AppConfig } from "../types/index.ts";
import endpoints from "./endpoints.json";
import { AppError } from "./error.ts";
import type { HttpClientPool, HttpFetchOptions } from "./net.ts";
import { drainResponse } from "./response.ts";

export const DEFAULT_GITHUB_MIRRORS: readonly string[] =
  endpoints.githubMirrors;

const GITHUB_DOWNLOAD_PREFIXES: readonly string[] =
  endpoints.githubDownloadPrefixes;

let preferredMirrorPrefix: string | null = null;

export const isGithubDownloadUrl = (url: string) =>
  GITHUB_DOWNLOAD_PREFIXES.some((prefix) => url.startsWith(prefix));

export const isOfficialGithubUrl = (url: string) =>
  url.startsWith("https://api.github.com/") || isGithubDownloadUrl(url);

function normalizeMirrorPrefix(mirror: string): string {
  const trimmed = mirror.trim();
  return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
}

export function rewriteGithubUrl(
  url: string,
  mirror: string | null | undefined,
): string {
  return mirror?.trim() && isGithubDownloadUrl(url)
    ? `${normalizeMirrorPrefix(mirror)}${url}`
    : url;
}

export function githubCandidateUrls(
  url: string,
  userMirror: string | null | undefined,
): string[] {
  if (!isGithubDownloadUrl(url)) return [url];
  const userPrefix = userMirror?.trim()
    ? normalizeMirrorPrefix(userMirror)
    : null;
  const mirrorUrls = [
    ...(preferredMirrorPrefix ? [`${preferredMirrorPrefix}${url}`] : []),
    ...DEFAULT_GITHUB_MIRRORS.map((mirror) => `${mirror}${url}`),
  ];
  return [
    ...new Set(
      userPrefix
        ? [`${userPrefix}${url}`, ...mirrorUrls, url]
        : [url, ...mirrorUrls],
    ),
  ];
}

export function buildGithubHeaders(
  url: string,
  config: Pick<AppConfig, "github_token">,
  extraHeaders?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = { ...extraHeaders };
  const token = config.github_token?.trim();
  if (isOfficialGithubUrl(url) && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (url.startsWith("https://api.github.com/")) {
    headers.Accept = "application/vnd.github+json";
  }
  return headers;
}

export function githubGet(
  http: HttpClientPool,
  url: string,
  config: Pick<AppConfig, "proxy_url" | "github_mirror" | "github_token">,
  options: HttpFetchOptions = {},
): Promise<Response> {
  const finalUrl = rewriteGithubUrl(url, config.github_mirror);
  return http.request(finalUrl, config, {
    ...options,
    headers: buildGithubHeaders(finalUrl, config, options.headers),
  });
}

export interface HedgeRaceOptions<T, R> {
  hedgeDelayMs: number;
  maxConcurrent?: number;
  signal?: AbortSignal;
  onLaunch?: (candidate: T) => void;
  onSuccess?: (candidate: T, result: R, elapsedMs: number) => void;
  onFail?: (candidate: T, error: unknown, elapsedMs: number) => void;
  onLateSuccess?: (result: R) => void;
}

export function hedgeRace<T, R>(
  candidates: T[],
  runCandidate: (candidate: T, signal: AbortSignal) => Promise<R>,
  options: HedgeRaceOptions<T, R>,
): Promise<{ candidate: T; result: R }> {
  const maxConcurrent = Math.max(1, options.maxConcurrent ?? candidates.length);
  const inFlightControllers = new Set<AbortController>();

  return new Promise((resolve, reject) => {
    let nextIndex = 0;
    let inFlight = 0;
    let settled = false;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
    const errors: { candidate: T; err: unknown }[] = [];

    const clearHedgeTimer = () => {
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
    };

    const launchNext = () => {
      if (
        settled ||
        nextIndex >= candidates.length ||
        inFlight >= maxConcurrent
      ) {
        return;
      }
      const candidate = candidates[nextIndex++];
      inFlight++;
      options.onLaunch?.(candidate);
      const startedAt = performance.now();
      const attemptController = new AbortController();
      inFlightControllers.add(attemptController);
      const attemptSignal = options.signal
        ? AbortSignal.any([options.signal, attemptController.signal])
        : attemptController.signal;

      if (inFlight < maxConcurrent && nextIndex < candidates.length) {
        clearHedgeTimer();
        hedgeTimer = setTimeout(launchNext, options.hedgeDelayMs);
      }

      runCandidate(candidate, attemptSignal).then(
        (result) => {
          inFlight--;
          inFlightControllers.delete(attemptController);
          if (settled) {
            options.onLateSuccess?.(result);
            return;
          }
          settled = true;
          clearHedgeTimer();
          options.onSuccess?.(candidate, result, performance.now() - startedAt);
          for (const pending of inFlightControllers) pending.abort();
          inFlightControllers.clear();
          resolve({ candidate, result });
        },
        (error) => {
          inFlight--;
          inFlightControllers.delete(attemptController);
          if (settled) return;
          if (!options.signal?.aborted) {
            options.onFail?.(candidate, error, performance.now() - startedAt);
          }
          errors.push({ candidate, err: error });
          if (nextIndex < candidates.length && inFlight < maxConcurrent) {
            clearHedgeTimer();
            launchNext();
          } else if (nextIndex >= candidates.length && inFlight === 0) {
            settled = true;
            clearHedgeTimer();
            reject(errors);
          }
        },
      );
    };

    launchNext();
  });
}

export async function githubGetResilient(
  http: HttpClientPool,
  url: string,
  config: Pick<AppConfig, "proxy_url" | "github_mirror" | "github_token">,
  options: HttpFetchOptions = {},
): Promise<Response> {
  const candidates = githubCandidateUrls(url, config.github_mirror);
  const fetchCandidate = (candidateUrl: string, signal?: AbortSignal) =>
    http.request(candidateUrl, config, {
      ...options,
      signal,
      timeoutMs: options.timeoutMs ?? 10_000,
      headers: buildGithubHeaders(candidateUrl, config, options.headers),
    });

  if (candidates.length === 1) {
    return fetchCandidate(candidates[0], options.signal);
  }

  let lastResponse: Response | null = null;
  try {
    const { candidate: winnerUrl, result: response } = await hedgeRace(
      candidates,
      async (candidateUrl, signal) => {
        const res = await fetchCandidate(candidateUrl, signal);
        const isTerminalOfficialStatus =
          isOfficialGithubUrl(candidateUrl) &&
          (res.status === 401 || res.status === 403 || res.status === 404);
        if (res.ok || isTerminalOfficialStatus) return res;
        await drainResponse(lastResponse);
        lastResponse = res;
        throw AppError.http(`HTTP ${res.status}`);
      },
      {
        hedgeDelayMs: 280,
        signal: options.signal,
        onLateSuccess: (lateRes) => {
          void drainResponse(lateRes);
        },
      },
    );

    const matchedPrefix = winnerUrl.endsWith(url)
      ? winnerUrl.slice(0, winnerUrl.length - url.length)
      : "";
    if (winnerUrl === url) {
      preferredMirrorPrefix = null;
    } else if (DEFAULT_GITHUB_MIRRORS.includes(matchedPrefix)) {
      preferredMirrorPrefix = matchedPrefix;
    }

    if (lastResponse && lastResponse !== response) {
      void drainResponse(lastResponse);
    }
    return response;
  } catch (error) {
    if (lastResponse) return lastResponse;
    const cause = Array.isArray(error) ? error.at(-1)?.err : error;
    if (cause instanceof AppError) throw cause;
    throw AppError.source(
      cause instanceof Error ? cause.message : `Failed to fetch ${url}`,
    );
  }
}

export function fetchWithGithubFallback(
  http: HttpClientPool,
  url: string,
  config: Pick<AppConfig, "proxy_url" | "github_mirror" | "github_token">,
  options: HttpFetchOptions = {},
): Promise<Response> {
  return isOfficialGithubUrl(url)
    ? githubGetResilient(http, url, config, options)
    : http.request(url, config, options);
}
