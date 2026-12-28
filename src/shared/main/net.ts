import type { AppConfig } from "../types/index.ts";
import { AppError, formatError } from "./error.ts";
import { drainResponse } from "./response.ts";

export {
  buildGithubHeaders,
  DEFAULT_GITHUB_MIRRORS,
  fetchWithGithubFallback,
  githubCandidateUrls,
  githubGet,
  githubGetResilient,
  type HedgeRaceOptions,
  hedgeRace,
  isGithubDownloadUrl,
  isOfficialGithubUrl,
  rewriteGithubUrl,
} from "./githubNet.ts";
export { drainResponse } from "./response.ts";

declare const __APP_VERSION__: string | undefined;
export const APP_VERSION =
  typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "1.0.0";
export const DEFAULT_USER_AGENT = `FreeSteam/${APP_VERSION} (+https://github.com/ChouChiu/free-steam)`;

const NET_PARTITION = "freesteam-net";
const ORIGIN_WARM_TTL_MS = 25_000;
const MAX_WARM_ORIGINS = 512;

function extractOrigin(url: string): string | null {
  try {
    return new URL(url).origin;
  } catch {
    return null;
  }
}

export interface HttpFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type FetchLike = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface ParsedProxyRule {
  proxyRules: string;
  username?: string;
  password?: string;
}

export function parseProxyRules(proxyUrl: string): ParsedProxyRule {
  let parsed: URL;
  try {
    parsed = new URL(proxyUrl);
  } catch (error) {
    throw AppError.config(
      `Invalid proxy URL '${proxyUrl}': ${formatError(error)}`,
    );
  }

  const protocol = parsed.protocol.toLowerCase();
  const host = parsed.hostname;
  const isSocks = /^socks[45][ah]?:$/.test(protocol);
  const isHttp = protocol === "http:" || protocol === "https:";
  if (!isSocks && !isHttp) {
    throw AppError.config(`Unsupported proxy protocol '${parsed.protocol}'`);
  }

  const defaultPort = isSocks ? 1080 : protocol === "https:" ? 443 : 80;
  const port = parsed.port ? Number(parsed.port) : defaultPort;
  const scheme = isSocks
    ? protocol.startsWith("socks4")
      ? "socks4"
      : "socks5"
    : protocol.slice(0, -1);

  return {
    proxyRules: `${scheme}://${host}:${port}`,
    ...(parsed.username
      ? { username: decodeURIComponent(parsed.username) }
      : {}),
    ...(parsed.password
      ? { password: decodeURIComponent(parsed.password) }
      : {}),
  };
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

interface ElectronNetSession {
  fetch: FetchLike;
  setProxy: Electron.Session["setProxy"];
  closeAllConnections: () => Promise<void>;
}

type ElectronLoginListener = (
  event: Electron.Event,
  contents: Electron.WebContents | null,
  responseDetails: Electron.AuthenticationResponseDetails,
  authInfo: Electron.AuthInfo,
  callback: (username?: string, password?: string) => void,
) => void;

interface ElectronNetRuntime {
  createSession: () => ElectronNetSession;
  subscribeLogin: (listener: ElectronLoginListener) => () => void;
}

async function loadElectronNetRuntime(): Promise<ElectronNetRuntime | null> {
  if (!process.versions.electron) return null;
  const { app, session } = await import("electron");
  return {
    createSession: () => session.fromPartition(NET_PARTITION, { cache: false }),
    subscribeLogin(listener) {
      app.on("login", listener);
      return () => app.removeListener("login", listener);
    },
  };
}

export class HttpClientPool {
  private activeProxyKey: string | null | undefined;
  private activeTransport: FetchLike | null = null;
  private pendingProxyKey: string | null | undefined;
  private pendingTransport: Promise<FetchLike> | null = null;
  private electronSession: ElectronNetSession | null = null;
  private pendingSession: Promise<ElectronNetSession | null> | null = null;
  private proxyAuth: { username?: string; password?: string } | null = null;
  private unsubscribeLogin: (() => void) | null = null;
  private generation = 0;
  private disposed = false;
  private readonly warmOriginsMap = new Map<string, number>();

  constructor(
    private readonly customFetch?: FetchLike,
    private readonly loadRuntime = loadElectronNetRuntime,
  ) {}

  isOriginWarm(url: string, now = Date.now()): boolean {
    const origin = extractOrigin(url);
    if (!origin) return false;
    const ts = this.warmOriginsMap.get(origin);
    if (ts === undefined) return false;
    if (now - ts < ORIGIN_WARM_TTL_MS) return true;
    this.warmOriginsMap.delete(origin);
    return false;
  }

  markOriginWarm(url: string, now = Date.now()): void {
    const origin = extractOrigin(url);
    if (!origin || this.disposed) return;
    this.warmOriginsMap.delete(origin);
    this.warmOriginsMap.set(origin, now);
    if (this.warmOriginsMap.size > MAX_WARM_ORIGINS) {
      const oldest = this.warmOriginsMap.keys().next();
      if (!oldest.done) this.warmOriginsMap.delete(oldest.value);
    }
  }

  async warmup(proxyUrl: string | null | undefined): Promise<void> {
    await this.getTransportByProxy(proxyUrl);
  }

  async warmOrigins(
    urls: string[],
    config: Pick<AppConfig, "proxy_url">,
    timeoutMs = 3_500,
  ): Promise<void> {
    await this.getTransportByProxy(config.proxy_url);
    const seen = new Set<string>();
    const coldUrls: string[] = [];
    const now = Date.now();
    for (const url of urls) {
      const origin = extractOrigin(url);
      if (!origin || seen.has(origin) || this.isOriginWarm(url, now)) continue;
      seen.add(origin);
      coldUrls.push(url);
    }
    if (!coldUrls.length) return;
    await Promise.allSettled(
      coldUrls.map(async (url) => {
        const res = await this.request(url, config, {
          method: "HEAD",
          timeoutMs,
        });
        await drainResponse(res);
      }),
    );
  }

  private assertActive(): void {
    if (this.disposed) throw AppError.http("HTTP client pool is disposed");
  }

  private getElectronSession(): Promise<ElectronNetSession | null> {
    if (this.electronSession) return Promise.resolve(this.electronSession);
    this.pendingSession ??= this.loadRuntime()
      .then((runtime) => {
        this.assertActive();
        if (!runtime) return null;
        const ses = runtime.createSession();
        this.unsubscribeLogin = runtime.subscribeLogin(
          (event, _wc, _req, authInfo, callback) => {
            if (authInfo.isProxy && this.proxyAuth?.username) {
              event.preventDefault();
              callback(this.proxyAuth.username, this.proxyAuth.password ?? "");
            }
          },
        );
        this.electronSession = ses;
        return ses;
      })
      .finally(() => {
        this.pendingSession = null;
      });
    return this.pendingSession;
  }

  async getTransportByProxy(
    proxyUrl: string | null | undefined,
  ): Promise<FetchLike> {
    this.assertActive();
    const proxyKey = proxyUrl?.trim() || null;
    if (this.activeTransport && this.activeProxyKey === proxyKey) {
      return this.activeTransport;
    }
    if (this.pendingTransport && this.pendingProxyKey === proxyKey) {
      return this.pendingTransport;
    }

    const requestGen = ++this.generation;
    this.pendingProxyKey = proxyKey;

    const creation = (async (): Promise<FetchLike> => {
      const rule = proxyKey ? parseProxyRules(proxyKey) : null;
      if (this.customFetch) return this.customFetch;

      const ses = await this.getElectronSession();
      this.assertActive();
      if (ses) {
        this.proxyAuth = rule?.username
          ? { username: rule.username, password: rule.password }
          : null;
        await ses.setProxy(
          rule ? { proxyRules: rule.proxyRules } : { mode: "direct" },
        );
        return (input, init) => ses.fetch(input, init);
      }

      return (input, init) => globalThis.fetch(input, init);
    })().then(
      (transport) => {
        this.assertActive();
        if (requestGen !== this.generation) return transport;
        this.activeProxyKey = proxyKey;
        this.activeTransport = transport;
        this.pendingProxyKey = undefined;
        this.pendingTransport = null;
        return transport;
      },
      (error) => {
        if (this.pendingTransport === creation) {
          this.pendingProxyKey = undefined;
          this.pendingTransport = null;
        }
        throw error;
      },
    );

    this.pendingTransport = creation;
    return creation;
  }

  invalidate(): void {
    this.generation++;
    this.activeProxyKey = undefined;
    this.pendingProxyKey = undefined;
    this.activeTransport = null;
    this.pendingTransport = null;
    this.proxyAuth = null;
    this.warmOriginsMap.clear();
  }

  trimIdle(now = Date.now()): void {
    for (const [origin, ts] of this.warmOriginsMap) {
      if (now - ts >= ORIGIN_WARM_TTL_MS) this.warmOriginsMap.delete(origin);
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.invalidate();
    this.unsubscribeLogin?.();
    this.unsubscribeLogin = null;
    void this.electronSession?.closeAllConnections().catch(() => undefined);
    this.electronSession = null;
  }

  async requestWithProxy(
    url: string,
    proxyUrl: string | null | undefined,
    options: HttpFetchOptions = {},
  ): Promise<Response> {
    const fetchFn = await this.getTransportByProxy(proxyUrl);
    this.assertActive();
    const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 20_000);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    try {
      const response = await fetchFn(url, {
        method: options.method ?? "GET",
        headers: { "User-Agent": DEFAULT_USER_AGENT, ...options.headers },
        signal,
        redirect: "follow",
      });
      this.markOriginWarm(url);
      return response;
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
