import { AppError, formatError } from "@shared/main/error.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import {
  drainResponse,
  githubGetResilient,
  type HttpClientPool,
  isOfficialGithubUrl,
  rewriteGithubUrl,
} from "@shared/main/net.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
} from "@shared/types/index.ts";
import { buildApiAuthHeaders, encodeApiKey } from "./hydrator.ts";
import {
  extractDownloadUrlFromObject,
  isZipMagic,
  parseBytesAsBundle,
  parseJsonObjectManifest,
} from "./parser.ts";

export { fetchDepotManifestBytes, isDepotHydrator } from "./hydrator.ts";
export {
  parseJsonManifestResponse,
  parseManifestFilename,
  parseZipBytesAsync,
} from "./parser.ts";

const textDecoder = new TextDecoder("utf-8", { fatal: false });

export async function fetchHttpApi(
  http: HttpClientPool,
  cfg: AppConfig,
  src: SourceConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const encodedKey = encodeApiKey(src.api_key);
  const url = src.repo_or_url
    .replace("{appid}", String(appId))
    .replace("{apikey}", encodedKey);

  const headers = buildApiAuthHeaders(src);
  const resp = isOfficialGithubUrl(url)
    ? await githubGetResilient(http, url, cfg, { headers, signal })
    : await http.request(url, cfg, { headers, signal });
  if (!resp.ok) {
    await drainResponse(resp);
    throw AppError.source(`[${src.name}] HTTP ${resp.status}`);
  }

  const contentType = (resp.headers.get("content-type") ?? "").toLowerCase();
  const bytes = new Uint8Array(await resp.arrayBuffer());

  if (!contentType.includes("zip") && !isZipMagic(bytes)) {
    const text = textDecoder.decode(bytes);
    if (contentType.includes("json") || text.trimStart().startsWith("{")) {
      let parsedObj: Record<string, unknown> | null = null;
      try {
        const val = JSON.parse(text);
        if (val && typeof val === "object") {
          parsedObj = val as Record<string, unknown>;
        }
      } catch {
        parsedObj = null;
      }

      if (parsedObj) {
        const bundle = parseJsonObjectManifest(appId, src.id, parsedObj);
        if (bundle) return bundle;
        const dlUrl = extractDownloadUrlFromObject(parsedObj);
        if (dlUrl) {
          const hopResp = await http.request(dlUrl, cfg, { signal });
          if (!hopResp.ok) {
            await drainResponse(hopResp);
            throw AppError.source(
              `[${src.name}] Redirect HTTP ${hopResp.status}`,
            );
          }
          const hopCt = (
            hopResp.headers.get("content-type") ?? ""
          ).toLowerCase();
          const hopBytes = new Uint8Array(await hopResp.arrayBuffer());
          return parseBytesAsBundle(appId, src, hopCt, hopBytes);
        }
      }
    }

    return parseBytesAsBundle(appId, src, contentType, bytes, text, true);
  }

  return parseBytesAsBundle(appId, src, contentType, bytes);
}

export async function pingHttpApi(
  http: HttpClientPool,
  src: SourceConfig,
  cfg: AppConfig,
): Promise<ProbeResult> {
  const encodedKey = encodeApiKey(src.api_key);
  const rawUrl = src.repo_or_url
    .replace("{appid}", "440")
    .replace("{depotid}", "441")
    .replace("{manifestid}", "1")
    .replace("{apikey}", encodedKey);
  const url = rewriteGithubUrl(rawUrl, cfg.github_mirror);
  const start = Date.now();
  try {
    const resp = await http.request(url, cfg, {
      method: "HEAD",
      headers: buildApiAuthHeaders(src),
    });
    const ms = Date.now() - start;
    await drainResponse(resp);
    return {
      source_id: src.id,
      ok: resp.status < 500,
      latency_ms: ms,
      message: `HTTP ${resp.status} (${ms}ms)`,
    };
  } catch (err) {
    return {
      source_id: src.id,
      ok: false,
      latency_ms: Date.now() - start,
      message: formatError(err),
    };
  }
}
