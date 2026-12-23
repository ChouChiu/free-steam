import { AppError, formatError } from "@shared/main/error.ts";
import {
  isZipMagic,
  type ManifestBundle,
  parseZipBytesAsync,
} from "@shared/main/manifest.ts";
import {
  drainResponse,
  fetchWithGithubFallback,
  githubGetResilient,
  type HttpClientPool,
  rewriteGithubUrl,
} from "@shared/main/net.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
} from "@shared/types/index.ts";
import {
  isDepotHydrator,
  resolveSourceAdapter,
} from "../shared/sourceClassify.ts";
import {
  parseJsonManifestBundle,
  parsePayloadBytes,
  utf8Decoder,
} from "./payloadParser.ts";

export { isDepotHydrator };

const encodeApiKey = (apiKey: string | null | undefined) =>
  apiKey?.trim() ? encodeURIComponent(apiKey.trim()) : "";

export function buildSourceHeaders(
  source: SourceConfig,
): Record<string, string> {
  const apiKey = source.api_key?.trim() ?? "";
  const headers: Record<string, string> = {};
  let usedHeaderPlaceholder = false;
  for (const [name, rawValue] of Object.entries(source.headers ?? {})) {
    if (rawValue.includes("{apikey}")) usedHeaderPlaceholder = true;
    headers[name] = rawValue.replaceAll("{apikey}", apiKey);
  }
  if (!apiKey) return headers;
  const urlUsesPlaceholder = source.repo_or_url.includes("{apikey}");
  const hasExplicitAuth = Object.keys(headers).some((name) => {
    const lower = name.toLowerCase();
    return lower === "x-api-key" || lower === "authorization";
  });
  if (!urlUsesPlaceholder && !usedHeaderPlaceholder && !hasExplicitAuth) {
    headers["X-API-Key"] = apiKey;
  }
  return headers;
}

export function resolveSourceProbeUrl(
  source: SourceConfig,
  config: Pick<AppConfig, "github_mirror">,
): string {
  if (source.kind === "git_hub_repo") {
    const repo = source.repo_or_url.trim().replace(/^\/+|\/+$/g, "");
    return rewriteGithubUrl(`https://github.com/${repo}`, config.github_mirror);
  }
  if (resolveSourceAdapter(source) === "key_lua" && source.index_url?.trim()) {
    return rewriteGithubUrl(source.index_url.trim(), config.github_mirror);
  }
  const probeUrl = source.repo_or_url
    .replace("{appid}", "440")
    .replace("{depotid}", "441")
    .replace("{manifestid}", "1")
    .replace("{apikey}", encodeApiKey(source.api_key));
  return rewriteGithubUrl(probeUrl, config.github_mirror);
}

export async function pingHead(
  http: HttpClientPool,
  sourceId: string,
  url: string,
  config: AppConfig,
  isHealthyStatus: (status: number) => boolean,
  headers?: Record<string, string>,
): Promise<ProbeResult> {
  await http.getTransportByProxy(config.proxy_url);
  const wasWarm = http.isOriginWarm(url);
  const measureOnce = async () => {
    const t0 = performance.now();
    const response = await http.request(url, config, {
      method: "HEAD",
      headers,
    });
    const latencyMs = Math.max(1, Math.round(performance.now() - t0));
    await drainResponse(response);
    return { status: response.status, latencyMs };
  };

  const startedAt = performance.now();
  try {
    let result = await measureOnce();
    if (!wasWarm && isHealthyStatus(result.status)) {
      // First request established DNS/TCP/TLS; measure steady-state HTTP/2 RTT.
      result = await measureOnce();
    }
    return {
      source_id: sourceId,
      ok: isHealthyStatus(result.status),
      latency_ms: result.latencyMs,
      message: `HTTP ${result.status} (${result.latencyMs}ms)`,
    };
  } catch (error) {
    return {
      source_id: sourceId,
      ok: false,
      latency_ms: Math.round(performance.now() - startedAt),
      message: formatError(error),
    };
  }
}

export async function fetchHttpApi(
  http: HttpClientPool,
  config: AppConfig,
  source: SourceConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const url = source.repo_or_url
    .replace("{appid}", String(appId))
    .replace("{apikey}", encodeApiKey(source.api_key));
  const response = await fetchWithGithubFallback(http, url, config, {
    headers: buildSourceHeaders(source),
    signal,
  });
  if (!response.ok) {
    await drainResponse(response);
    throw AppError.source(`[${source.name}] HTTP ${response.status}`);
  }

  const contentType = (
    response.headers.get("content-type") ?? ""
  ).toLowerCase();
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (contentType.includes("zip") || isZipMagic(bytes)) {
    return parseZipBytesAsync(appId, source.id, bytes);
  }

  const decodedText = utf8Decoder.decode(bytes);
  if (contentType.includes("json") || decodedText.trimStart().startsWith("{")) {
    try {
      const parsed = JSON.parse(decodedText) as Record<string, unknown>;
      if (parsed && typeof parsed === "object") {
        const directBundle = parseJsonManifestBundle(appId, source.id, parsed);
        if (directBundle) return directBundle;

        const redirectUrl = ["download_url", "zip_url", "manifest_url", "url"]
          .map((field) =>
            typeof parsed[field] === "string" ? parsed[field].trim() : "",
          )
          .find(
            (candidate) =>
              candidate.startsWith("https://") ||
              candidate.startsWith("http://"),
          );
        if (redirectUrl) {
          const redirected = await http.request(redirectUrl, config, {
            signal,
          });
          if (!redirected.ok) {
            await drainResponse(redirected);
            throw AppError.source(
              `[${source.name}] Redirect HTTP ${redirected.status}`,
            );
          }
          return parsePayloadBytes(
            appId,
            source,
            (redirected.headers.get("content-type") ?? "").toLowerCase(),
            new Uint8Array(await redirected.arrayBuffer()),
          );
        }
      }
    } catch (error) {
      if (error instanceof AppError) throw error;
    }
  }

  return parsePayloadBytes(appId, source, contentType, bytes, decodedText);
}

export async function fetchDepotManifestBytes(
  http: HttpClientPool,
  config: AppConfig,
  source: SourceConfig,
  depotId: number,
  manifestId: string,
): Promise<Uint8Array> {
  const url = source.repo_or_url
    .replace("{depotid}", String(depotId))
    .replace("{manifestid}", manifestId)
    .replace("{apikey}", encodeApiKey(source.api_key));
  const response = await fetchWithGithubFallback(http, url, config, {
    headers: buildSourceHeaders(source),
  });
  if (!response.ok) {
    await drainResponse(response);
    throw AppError.source(
      `[${source.name}] HTTP ${response.status} for depot ${depotId}/${manifestId}`,
    );
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.byteLength || bytes[0] === 0x3c || bytes[0] === 0x7b) {
    throw AppError.source(
      `[${source.name}] Invalid .manifest payload for depot ${depotId}/${manifestId}`,
    );
  }
  return bytes;
}

export function pingHttpApi(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
): Promise<ProbeResult> {
  const adapter = resolveSourceAdapter(source);
  const isHealthyStatus =
    adapter === "hydrator"
      ? (status: number) =>
          (status >= 200 && status < 400) || status === 404 || status === 405
      : (status: number) => (status >= 200 && status < 400) || status === 405;
  return pingHead(
    http,
    source.id,
    resolveSourceProbeUrl(source, config),
    config,
    isHealthyStatus,
    buildSourceHeaders(source),
  );
}

export async function fetchGithubRepo(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const repo = source.repo_or_url.trim().replace(/^\/+|\/+$/g, "");
  const branch = (source.branch_template ?? "{appid}").replace(
    "{appid}",
    String(appId),
  );

  // Direct codeload branch archive: 1 request, zero GitHub REST API rate-limit quota.
  const zipResponse = await githubGetResilient(
    http,
    `https://codeload.github.com/${repo}/zip/refs/heads/${branch}`,
    config,
    { signal },
  );
  if (!zipResponse.ok) {
    await drainResponse(zipResponse);
    throw AppError.source(
      `[${source.name}] HTTP ${zipResponse.status} for branch '${branch}'`,
    );
  }
  return parseZipBytesAsync(
    appId,
    source.id,
    new Uint8Array(await zipResponse.arrayBuffer()),
  );
}

export function pingGithubRepo(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
): Promise<ProbeResult> {
  return pingHead(
    http,
    source.id,
    resolveSourceProbeUrl(source, config),
    config,
    (status) => status >= 200 && status < 400,
  );
}
