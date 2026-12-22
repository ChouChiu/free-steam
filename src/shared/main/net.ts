import type { AppConfig } from "../types/index.ts";
import { AppError, formatError } from "./error.ts";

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

declare const __APP_VERSION__: string | undefined;
export const APP_VERSION =
  typeof __APP_VERSION__ === "string" ? __APP_VERSION__ : "1.0.0";
export const DEFAULT_USER_AGENT = `FreeSteam/${APP_VERSION} (+https://github.com/ChouChiu/free-steam)`;

const NET_PARTITION = "freesteam-net";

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

export async function drainResponse(
  response: Response | null | undefined,
): Promise<void> {
  if (!response?.body) return;
  try {
    await response.body.cancel();
  } catch {
    // Response stream already closed or cancelled
  }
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
  setProxy: (config: { mode?: string; proxyRules?: string }) => Promise<void>;
  closeAllConnections?: () => Promise<void>;
}

export class HttpClientPool {
  private activeProxyKey: string | null | undefined;
  private activeTransport: FetchLike | null = null;
  private pendingProxyKey: string | null | undefined;
  private pendingTransport: Promise<FetchLike> | null = null;
  private electronSession: ElectronNetSession | null = null;
  private proxyAuth: { username?: string; password?: string } | null = null;
  private authHookRegistered = false;
  private generation = 0;
  private readonly customFetch?: FetchLike;

  constructor(customFetch?: FetchLike) {
    this.customFetch = customFetch;
  }

  private async getElectronSession(): Promise<ElectronNetSession | null> {
    if (!process.versions.electron) return null;
    if (this.electronSession) return this.electronSession;
    const { app, session } = await import("electron");
    const ses = session.fromPartition(NET_PARTITION, { cache: false });
    if (!this.authHookRegistered) {
      this.authHookRegistered = true;
      app.on("login", (event, _wc, _req, authInfo, callback) => {
        if (authInfo.isProxy && this.proxyAuth?.username) {
          event.preventDefault();
          callback(this.proxyAuth.username, this.proxyAuth.password ?? "");
        }
      });
    }
    this.electronSession = ses as unknown as ElectronNetSession;
    return this.electronSession;
  }

  async getTransportByProxy(
    proxyUrl: string | null | undefined,
  ): Promise<FetchLike> {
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

  private reset(closeConnections: boolean): void {
    this.generation++;
    this.activeProxyKey = undefined;
    this.pendingProxyKey = undefined;
    this.activeTransport = null;
    this.pendingTransport = null;
    this.proxyAuth = null;
    if (closeConnections) {
      void this.electronSession?.closeAllConnections?.().catch(() => undefined);
    }
  }

  invalidate = () => this.reset(false);
  dispose = () => this.reset(true);

  async requestWithProxy(
    url: string,
    proxyUrl: string | null | undefined,
    options: HttpFetchOptions = {},
  ): Promise<Response> {
    const fetchFn = await this.getTransportByProxy(proxyUrl);
    const timeoutSignal = AbortSignal.timeout(options.timeoutMs ?? 20_000);
    const signal = options.signal
      ? AbortSignal.any([options.signal, timeoutSignal])
      : timeoutSignal;

    try {
      return await fetchFn(url, {
        method: options.method ?? "GET",
        headers: { "User-Agent": DEFAULT_USER_AGENT, ...options.headers },
        signal,
        redirect: "follow",
      });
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
