import type { Dispatcher } from "undici";
import type { AppConfig } from "../types/index.ts";
import endpoints from "./endpoints.json";
import { AppError, formatError } from "./error.ts";

let undiciPromise: Promise<typeof import("undici")> | null = null;
let fetchSocksPromise: Promise<typeof import("fetch-socks")> | null = null;
const loadUndici = () => (undiciPromise ??= import("undici"));
const loadFetchSocks = () => (fetchSocksPromise ??= import("fetch-socks"));

declare const __APP_VERSION__: string | undefined;
export const APP_VERSION =
  typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "1.0.0";
export const DEFAULT_USER_AGENT = `FreeSteam/${APP_VERSION} (+https://github.com/ChouChiu/free-steam)`;

export const DEFAULT_GITHUB_MIRRORS: readonly string[] =
  endpoints.githubMirrors;

const GITHUB_DOWNLOAD_PREFIXES: readonly string[] =
  endpoints.githubDownloadPrefixes;

const POOL_OPTIONS = {
  connect: { timeout: 10_000 },
  keepAliveTimeout: 30_000,
  keepAliveMaxTimeout: 60_000,
  headersTimeout: 15_000,
  bodyTimeout: 30_000,
  connections: 16,
};

let preferredMirrorPrefix: string | null = null;

export interface HttpFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function drainResponse(
  response: Response | null | undefined,
): Promise<void> {
  await response?.body?.cancel().catch(() => {});
}

export function validateExternalUrl(rawUrl: string): string {
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw AppError.config(
      `Unsupported external URL protocol: ${parsed.protocol}`,
    );
  }
  return parsed.toString();
}

export class HttpClientPool {
  private activeProxyKey: string | null | undefined;
  private activeDispatcher: Dispatcher | null = null;
  private pendingProxyKey: string | null | undefined;
  private pendingDispatcher: Promise<Dispatcher> | null = null;
  private generation = 0;

  async getDispatcherByProxy(
    proxyUrl: string | null | undefined,
  ): Promise<Dispatcher> {
    const proxyKey = proxyUrl?.trim() || null;
    if (this.activeDispatcher && this.activeProxyKey === proxyKey) {
      return this.activeDispatcher;
    }
    if (this.pendingDispatcher && this.pendingProxyKey === proxyKey) {
      return this.pendingDispatcher;
    }

    const requestGen = ++this.generation;
    this.pendingProxyKey = proxyKey;

    const creation = buildDispatcher(proxyKey).then(
      (dispatcher) => {
        if (requestGen !== this.generation) {
          void dispatcher.close?.().catch(() => {});
          return dispatcher;
        }
        void this.activeDispatcher?.close?.().catch(() => {});
        this.activeProxyKey = proxyKey;
        this.activeDispatcher = dispatcher;
        this.pendingProxyKey = undefined;
        this.pendingDispatcher = null;
        return dispatcher;
      },
      (error) => {
        if (this.pendingDispatcher === creation) {
          this.pendingProxyKey = undefined;
          this.pendingDispatcher = null;
        }
        throw error;
      },
    );

    this.pendingDispatcher = creation;
    return creation;
  }

  getDispatcher = (config: Pick<AppConfig, "proxy_url">) =>
    this.getDispatcherByProxy(config.proxy_url);

  private reset(destroyImmediately: boolean): void {
    this.generation++;
    const previous = this.activeDispatcher;
    this.activeProxyKey = undefined;
    this.pendingProxyKey = undefined;
    this.activeDispatcher = null;
    this.pendingDispatcher = null;
    void (
      destroyImmediately ? previous?.destroy?.() : previous?.close?.()
    )?.catch(() => {});
  }

  invalidate = () => this.reset(false);
  dispose = () => this.reset(true);

  async requestWithProxy(
    url: string,
    proxyUrl: string | null | undefined,
    options: HttpFetchOptions = {},
  ): Promise<Response> {
    const [dispatcher, { fetch }] = await Promise.all([
      this.getDispatcherByProxy(proxyUrl),
      loadUndici(),
    ]);
    const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 20_000);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    try {
      return (await fetch(url, {
        method: options.method ?? "GET",
        headers: { "User-Agent": DEFAULT_USER_AGENT, ...options.headers },
        dispatcher,
        signal,
        redirect: "follow",
      })) as unknown as Response;
    } catch (error) {
      throw AppError.http(formatError(error));
    }
  }

  request = (
    url: string,
    config: Pick<AppConfig, "proxy_url">,
    options: HttpFetchOptions = {},
  ) => this.requestWithProxy(url, config.proxy_url, options);
}

async function buildDispatcher(proxyUrl: string | null): Promise<Dispatcher> {
  if (!proxyUrl) {
    return new (await loadUndici()).Agent({ ...POOL_OPTIONS, allowH2: true });
  }
  let parsed: URL;
  try {
    parsed = new URL(proxyUrl);
  } catch (error) {
    throw AppError.config(
      `Invalid proxy URL '${proxyUrl}': ${formatError(error)}`,
    );
  }

  const protocol = parsed.protocol.toLowerCase();
  if (/^socks[45][ah]?:$/.test(protocol)) {
    const { socksDispatcher } = await loadFetchSocks();
    return socksDispatcher(
      {
        type: protocol.startsWith("socks4") ? 4 : 5,
        host: parsed.hostname,
        port: parsed.port ? Number(parsed.port) : 1080,
        ...(parsed.username && { userId: decodeURIComponent(parsed.username) }),
        ...(parsed.password && {
          password: decodeURIComponent(parsed.password),
        }),
      },
      {
        connect: POOL_OPTIONS.connect,
        keepAliveTimeout: POOL_OPTIONS.keepAliveTimeout,
        connections: POOL_OPTIONS.connections,
      },
    ) as unknown as Dispatcher;
  }

  if (protocol === "http:" || protocol === "https:") {
    return new (await loadUndici()).ProxyAgent({
      uri: proxyUrl,
      ...POOL_OPTIONS,
    });
  }

  throw AppError.config(`Unsupported proxy protocol '${parsed.protocol}'`);
}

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
  const controller = new AbortController();
  const raceSignal = options.signal
    ? AbortSignal.any([options.signal, controller.signal])
    : controller.signal;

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

      if (inFlight < maxConcurrent && nextIndex < candidates.length) {
        clearHedgeTimer();
        hedgeTimer = setTimeout(launchNext, options.hedgeDelayMs);
      }

      runCandidate(candidate, raceSignal).then(
        (result) => {
          inFlight--;
          if (settled) {
            options.onLateSuccess?.(result);
            return;
          }
          settled = true;
          clearHedgeTimer();
          options.onSuccess?.(candidate, result, performance.now() - startedAt);
          controller.abort();
          resolve({ candidate, result });
        },
        (error) => {
          inFlight--;
          if (settled) return;
          if (!controller.signal.aborted) {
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
        hedgeDelayMs: 350,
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
