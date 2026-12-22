import type { Dispatcher } from "undici";
import type { AppConfig } from "../types/index.ts";
import { AppError } from "./error.ts";

let undiciPromise: Promise<typeof import("undici")> | null = null;
let fetchSocksPromise: Promise<typeof import("fetch-socks")> | null = null;

function loadUndici(): Promise<typeof import("undici")> {
  if (!undiciPromise) undiciPromise = import("undici");
  return undiciPromise;
}

function loadFetchSocks(): Promise<typeof import("fetch-socks")> {
  if (!fetchSocksPromise) fetchSocksPromise = import("fetch-socks");
  return fetchSocksPromise;
}

declare const __APP_VERSION__: string | undefined;

export const APP_VERSION =
  typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "0.2.0";

export const DEFAULT_USER_AGENT = `FreeSteam/${APP_VERSION} (+https://github.com/free-steam)`;

export const DEFAULT_GITHUB_MIRRORS: readonly string[] = [
  "https://gh-proxy.org/",
  "https://ghfast.top/",
  "https://gh-proxy.com/",
];

const DEFAULT_TIMEOUT_MS = 20_000;
const RESILIENT_CANDIDATE_TIMEOUT_MS = 10_000;
const MIRROR_HEDGE_DELAY_MS = 350;

let preferredMirrorPrefix: string | null = null;

export interface HttpFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export async function drainResponse(
  resp: Response | null | undefined,
): Promise<void> {
  if (!resp?.body) return;
  await resp.body.cancel().catch(() => {});
}

export function validateExternalUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  const parsed = new URL(trimmed);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw AppError.config(
      `Unsupported external URL protocol: ${parsed.protocol}`,
    );
  }
  return parsed.toString();
}

export class HttpClientPool {
  private cachedProxy: string | null | undefined = undefined;
  private dispatcher: Dispatcher | null = null;
  private pendingProxy: string | null | undefined = undefined;
  private pendingDispatcher: Promise<Dispatcher> | null = null;
  private generation = 0;

  async getDispatcherByProxy(
    proxyUrl: string | null | undefined,
  ): Promise<Dispatcher> {
    const proxyKey = proxyUrl?.trim() || null;
    if (this.dispatcher && this.cachedProxy === proxyKey) {
      return this.dispatcher;
    }
    if (this.pendingDispatcher && this.pendingProxy === proxyKey) {
      return this.pendingDispatcher;
    }

    const gen = ++this.generation;
    this.pendingProxy = proxyKey;
    const promise = buildDispatcher(proxyKey).then(
      (next) => {
        if (gen !== this.generation) {
          if (typeof next.close === "function") {
            void next.close().catch(() => {});
          }
          return next;
        }
        const old = this.dispatcher;
        this.cachedProxy = proxyKey;
        this.dispatcher = next;
        this.pendingProxy = undefined;
        this.pendingDispatcher = null;
        if (old && typeof old.close === "function") {
          void old.close().catch(() => {});
        }
        return next;
      },
      (err) => {
        if (this.pendingDispatcher === promise) {
          this.pendingProxy = undefined;
          this.pendingDispatcher = null;
        }
        throw err;
      },
    );
    this.pendingDispatcher = promise;
    return promise;
  }

  getDispatcher(cfg: Pick<AppConfig, "proxy_url">): Promise<Dispatcher> {
    return this.getDispatcherByProxy(cfg.proxy_url);
  }

  invalidate(): void {
    this.generation += 1;
    const old = this.dispatcher;
    this.cachedProxy = undefined;
    this.dispatcher = null;
    this.pendingProxy = undefined;
    this.pendingDispatcher = null;
    if (old && typeof old.close === "function") {
      void old.close().catch(() => {});
    }
  }

  dispose(): void {
    this.generation += 1;
    const old = this.dispatcher;
    this.cachedProxy = undefined;
    this.dispatcher = null;
    this.pendingProxy = undefined;
    this.pendingDispatcher = null;
    if (old && typeof old.destroy === "function") {
      void old.destroy().catch(() => {});
    }
  }

  async requestWithProxy(
    url: string,
    proxyUrl: string | null | undefined,
    options: HttpFetchOptions = {},
  ): Promise<Response> {
    const [dispatcher, { fetch: undiciFetch }] = await Promise.all([
      this.getDispatcherByProxy(proxyUrl),
      loadUndici(),
    ]);
    const timeoutSignal = AbortSignal.timeout(
      options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
    );
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    try {
      const resp = await undiciFetch(url, {
        method: options.method ?? "GET",
        headers: {
          "User-Agent": DEFAULT_USER_AGENT,
          ...(options.headers ?? {}),
        },
        dispatcher,
        signal,
        redirect: "follow",
      });
      return resp as unknown as Response;
    } catch (err) {
      throw AppError.http(err instanceof Error ? err.message : String(err));
    }
  }

  async request(
    url: string,
    cfg: Pick<AppConfig, "proxy_url">,
    options: HttpFetchOptions = {},
  ): Promise<Response> {
    return this.requestWithProxy(url, cfg.proxy_url, options);
  }
}

async function buildDispatcher(proxyStr: string | null): Promise<Dispatcher> {
  if (!proxyStr) {
    const { Agent } = await loadUndici();
    return new Agent({
      connect: { timeout: 10_000 },
      keepAliveTimeout: 30_000,
      keepAliveMaxTimeout: 60_000,
      headersTimeout: 15_000,
      bodyTimeout: 30_000,
      connections: 16,
      allowH2: true,
    });
  }

  let parsed: URL;
  try {
    parsed = new URL(proxyStr);
  } catch (err) {
    throw AppError.config(
      `Invalid proxy URL '${proxyStr}': ${err instanceof Error ? err.message : String(err)}`,
    );
  }

  const protocol = parsed.protocol.toLowerCase();
  if (
    protocol === "socks5:" ||
    protocol === "socks5h:" ||
    protocol === "socks4:" ||
    protocol === "socks4a:"
  ) {
    const { socksDispatcher } = await loadFetchSocks();
    const userId = parsed.username
      ? decodeURIComponent(parsed.username)
      : undefined;
    const password = parsed.password
      ? decodeURIComponent(parsed.password)
      : undefined;
    return socksDispatcher(
      {
        type: protocol.startsWith("socks4") ? 4 : 5,
        host: parsed.hostname,
        port: parsed.port ? Number(parsed.port) : 1080,
        ...(userId ? { userId } : {}),
        ...(password ? { password } : {}),
      },
      {
        connect: { timeout: 10_000 },
        keepAliveTimeout: 30_000,
        connections: 16,
      },
    ) as unknown as Dispatcher;
  }

  if (protocol === "http:" || protocol === "https:") {
    const { ProxyAgent } = await loadUndici();
    return new ProxyAgent({
      uri: proxyStr,
      connect: { timeout: 10_000 },
      keepAliveTimeout: 30_000,
      keepAliveMaxTimeout: 60_000,
      headersTimeout: 15_000,
      bodyTimeout: 30_000,
      connections: 16,
    });
  }

  throw AppError.config(`Unsupported proxy protocol '${parsed.protocol}'`);
}

export function isOfficialGithubUrl(url: string): boolean {
  return url.startsWith("https://api.github.com/") || isGithubDownloadUrl(url);
}

export function isGithubDownloadUrl(url: string): boolean {
  return (
    url.startsWith("https://raw.githubusercontent.com/") ||
    url.startsWith("https://github.com/") ||
    url.startsWith("https://codeload.github.com/") ||
    url.startsWith("https://objects.githubusercontent.com/")
  );
}

function normalizeMirrorPrefix(mirror: string): string {
  const trimmed = mirror.trim();
  return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
}

export function rewriteGithubUrl(
  url: string,
  mirror: string | null | undefined,
): string {
  const mirrorRaw = mirror?.trim();
  if (!mirrorRaw || !isGithubDownloadUrl(url)) return url;
  return `${normalizeMirrorPrefix(mirrorRaw)}${url}`;
}

export function githubCandidateUrls(
  url: string,
  userMirror: string | null | undefined,
): string[] {
  if (!isGithubDownloadUrl(url)) return [url];

  const candidates: string[] = [];
  const pushUnique = (item: string) => {
    if (!candidates.includes(item)) candidates.push(item);
  };

  const userPrefix = userMirror?.trim()
    ? normalizeMirrorPrefix(userMirror)
    : null;

  if (userPrefix) {
    pushUnique(`${userPrefix}${url}`);
    if (preferredMirrorPrefix) pushUnique(`${preferredMirrorPrefix}${url}`);
    for (const mirror of DEFAULT_GITHUB_MIRRORS) {
      pushUnique(`${mirror}${url}`);
    }
    pushUnique(url);
  } else {
    pushUnique(url);
    if (preferredMirrorPrefix) pushUnique(`${preferredMirrorPrefix}${url}`);
    for (const mirror of DEFAULT_GITHUB_MIRRORS) {
      pushUnique(`${mirror}${url}`);
    }
  }

  return candidates;
}

export function buildGithubHeaders(
  targetUrl: string,
  cfg: Pick<AppConfig, "github_token">,
  extra?: Record<string, string>,
): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = cfg.github_token?.trim();
  if (isOfficialGithubUrl(targetUrl) && token) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (targetUrl.startsWith("https://api.github.com/")) {
    headers.Accept = "application/vnd.github+json";
  }
  return headers;
}

export async function githubGet(
  http: HttpClientPool,
  url: string,
  cfg: Pick<AppConfig, "proxy_url" | "github_mirror" | "github_token">,
  options: HttpFetchOptions = {},
): Promise<Response> {
  const finalUrl = rewriteGithubUrl(url, cfg.github_mirror);
  return http.request(finalUrl, cfg, {
    ...options,
    headers: buildGithubHeaders(finalUrl, cfg, options.headers),
  });
}

function recordWinningMirror(candidate: string, originalUrl: string): void {
  if (candidate === originalUrl) {
    preferredMirrorPrefix = null;
    return;
  }
  if (candidate.endsWith(originalUrl)) {
    const prefix = candidate.slice(0, candidate.length - originalUrl.length);
    if (DEFAULT_GITHUB_MIRRORS.includes(prefix)) {
      preferredMirrorPrefix = prefix;
    }
  }
}

/**
 * Hedged GitHub mirror racing: launches primary immediately and hedges the
 * next candidate after 350ms, aborting losing in-flight requests on first hit.
 */
export async function githubGetResilient(
  http: HttpClientPool,
  url: string,
  cfg: Pick<AppConfig, "proxy_url" | "github_mirror" | "github_token">,
  options: HttpFetchOptions = {},
): Promise<Response> {
  const candidates = githubCandidateUrls(url, cfg.github_mirror);
  const timeoutMs = options.timeoutMs ?? RESILIENT_CANDIDATE_TIMEOUT_MS;
  if (candidates.length === 1) {
    return http.request(candidates[0], cfg, {
      ...options,
      timeoutMs,
      headers: buildGithubHeaders(candidates[0], cfg, options.headers),
    });
  }

  const raceAbort = new AbortController();
  const signal = options.signal
    ? AbortSignal.any([options.signal, raceAbort.signal])
    : raceAbort.signal;

  return new Promise<Response>((resolve, reject) => {
    let nextIdx = 0;
    let inFlight = 0;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let lastResp: Response | null = null;
    let lastErr: unknown = null;

    const cleanupTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const finish = (resp: Response, winnerCandidate: string) => {
      if (settled) {
        void drainResponse(resp);
        return;
      }
      settled = true;
      cleanupTimer();
      recordWinningMirror(winnerCandidate, url);
      raceAbort.abort();
      if (lastResp && lastResp !== resp) void drainResponse(lastResp);
      resolve(resp);
    };

    const checkDone = () => {
      if (settled) return;
      if (nextIdx >= candidates.length && inFlight === 0) {
        settled = true;
        cleanupTimer();
        if (lastResp) resolve(lastResp);
        else if (lastErr instanceof AppError) reject(lastErr);
        else {
          reject(
            AppError.source(
              lastErr instanceof Error
                ? lastErr.message
                : `Failed to fetch ${url}`,
            ),
          );
        }
      }
    };

    const launchNext = () => {
      if (settled || nextIdx >= candidates.length) return;
      const candidate = candidates[nextIdx++];
      inFlight += 1;

      if (nextIdx < candidates.length) {
        cleanupTimer();
        timer = setTimeout(launchNext, MIRROR_HEDGE_DELAY_MS);
      }

      void http
        .request(candidate, cfg, {
          ...options,
          signal,
          timeoutMs,
          headers: buildGithubHeaders(candidate, cfg, options.headers),
        })
        .then(async (resp) => {
          inFlight -= 1;
          if (settled) {
            await drainResponse(resp);
            return;
          }
          if (
            resp.ok ||
            (isOfficialGithubUrl(candidate) &&
              (resp.status === 401 ||
                resp.status === 403 ||
                resp.status === 404))
          ) {
            finish(resp, candidate);
            return;
          }
          await drainResponse(lastResp);
          lastResp = resp;
          if (inFlight === 0) launchNext();
          checkDone();
        })
        .catch((err) => {
          inFlight -= 1;
          if (settled) return;
          lastErr = err;
          if (inFlight === 0) launchNext();
          checkDone();
        });
    };

    launchNext();
  });
}
