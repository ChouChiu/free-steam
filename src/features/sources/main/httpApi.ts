import { AppError, formatError } from "@shared/main/error.ts";
import {
  buildBundleFromEntries,
  type DepotManifest,
  isManifestZipEntry,
  isZipMagic,
  luaTextToBundle,
  type ManifestBundle,
  mergeDepot,
  parseZipBytesAsync,
  validateHexKeyOrNull,
} from "@shared/main/manifest.ts";
import {
  drainResponse,
  fetchWithGithubFallback,
  githubGet,
  githubGetResilient,
  type HttpClientPool,
  rewriteGithubUrl,
} from "@shared/main/net.ts";
import { readDepotKeys } from "@shared/steam/vdf.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
} from "@shared/types/index.ts";
import pLimit from "p-limit";
import apiKeyGuides from "../shared/apiKeyGuides.json";
import { isDepotHydrator } from "../shared/sourceClassify.ts";

export { isDepotHydrator };

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

const encodeApiKey = (apiKey: string | null | undefined) =>
  apiKey?.trim() ? encodeURIComponent(apiKey.trim()) : "";

export function buildApiAuthHeaders(
  source: SourceConfig,
): Record<string, string> {
  const apiKey = source.api_key?.trim();
  if (!apiKey || source.repo_or_url.includes("{apikey}")) return {};
  const lowerUrl = source.repo_or_url.toLowerCase();
  const matchedGuide = apiKeyGuides.find(
    (guide) => guide.authHeader && lowerUrl.includes(guide.hostMatch),
  );
  return { [matchedGuide?.authHeader ?? "X-API-Key"]: apiKey };
}

export async function pingHead(
  http: HttpClientPool,
  sourceId: string,
  url: string,
  config: AppConfig,
  isHealthyStatus: (status: number) => boolean,
  headers?: Record<string, string>,
): Promise<ProbeResult> {
  const startedAt = Date.now();
  try {
    const response = await http.request(url, config, {
      method: "HEAD",
      headers,
    });
    const latencyMs = Date.now() - startedAt;
    await drainResponse(response);
    return {
      source_id: sourceId,
      ok: isHealthyStatus(response.status),
      latency_ms: latencyMs,
      message: `HTTP ${response.status} (${latencyMs}ms)`,
    };
  } catch (error) {
    return {
      source_id: sourceId,
      ok: false,
      latency_ms: Date.now() - startedAt,
      message: formatError(error),
    };
  }
}

function parseNonNegativeInt(raw: unknown): number | null {
  if (typeof raw === "number" && Number.isInteger(raw) && raw >= 0) return raw;
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) {
    return Number(raw.trim());
  }
  return null;
}

function parseManifestId(raw: unknown): string | null {
  if (typeof raw === "string" && raw.trim()) return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(Math.trunc(raw));
  }
  return null;
}

function parseJsonManifestBundle(
  appId: number,
  sourceId: string,
  payload: Record<string, unknown>,
): ManifestBundle | null {
  for (const field of ["lua", "script"]) {
    if (typeof payload[field] === "string") {
      const bundle = luaTextToBundle(appId, sourceId, payload[field], appId);
      if (bundle) return bundle;
    }
  }

  const depots = new Map<number, DepotManifest>();
  if (Array.isArray(payload.keys)) {
    for (const item of payload.keys) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      const depotId = parseNonNegativeInt(entry.depotId ?? entry.depot_id);
      const key = validateHexKeyOrNull(entry.key ?? entry.decryption_key);
      const manifestId = parseManifestId(entry.manifestId ?? entry.manifest_id);
      if (depotId !== null && (key || manifestId)) {
        mergeDepot(depots, depotId, manifestId, key);
      }
    }
  }

  if (
    payload.depots &&
    typeof payload.depots === "object" &&
    !Array.isArray(payload.depots)
  ) {
    for (const [depotIdStr, rawDepot] of Object.entries(
      payload.depots as Record<string, unknown>,
    )) {
      if (
        !/^\d+$/.test(depotIdStr) ||
        !rawDepot ||
        typeof rawDepot !== "object"
      ) {
        continue;
      }
      const entry = rawDepot as Record<string, unknown>;
      const key = validateHexKeyOrNull(
        entry.key ?? entry.decryption_key ?? entry.DecryptionKey,
      );
      const manifestId = parseManifestId(entry.manifest_id ?? entry.manifestId);
      if (key || manifestId) {
        mergeDepot(depots, Number(depotIdStr), manifestId, key);
      }
    }
  }

  if (!depots.size) return null;
  return {
    app_id: appId,
    source_id: sourceId,
    depots: [...depots.values()].sort((a, b) => a.depot_id - b.depot_id),
    dlc_ids: [],
    tokens: [],
  };
}

async function parsePayloadBytes(
  appId: number,
  source: SourceConfig,
  contentType: string,
  bytes: Uint8Array,
  decodedText?: string,
): Promise<ManifestBundle> {
  if (contentType.includes("zip") || isZipMagic(bytes)) {
    return parseZipBytesAsync(appId, source.id, bytes);
  }
  const body = decodedText ?? utf8Decoder.decode(bytes);
  if (
    !decodedText &&
    (contentType.includes("json") || body.trimStart().startsWith("{"))
  ) {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === "object") {
        const bundle = parseJsonManifestBundle(
          appId,
          source.id,
          parsed as Record<string, unknown>,
        );
        if (bundle) return bundle;
      }
    } catch {}
  }

  if (body.includes("DecryptionKey")) {
    const keys = readDepotKeys(body);
    if (keys.size) {
      return {
        app_id: appId,
        source_id: source.id,
        depots: [...keys.entries()]
          .sort((a, b) => a[0] - b[0])
          .map(([depot_id, decryption_key]) => ({
            depot_id,
            manifest_id: null,
            decryption_key,
            manifest_filename: null,
            manifest_bytes: null,
          })),
        dlc_ids: [],
        tokens: [],
      };
    }
  }

  const luaBundle = luaTextToBundle(appId, source.id, body, appId);
  if (!luaBundle) {
    throw AppError.source(
      `[${source.name}] Unrecognized response format for AppID ${appId}`,
    );
  }
  return luaBundle;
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
    headers: buildApiAuthHeaders(source),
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
    headers: buildApiAuthHeaders(source),
  });
  if (!response.ok) {
    await drainResponse(response);
    throw AppError.source(
      `[${source.name}] HTTP ${response.status} for depot ${depotId}/${manifestId}`,
    );
  }

  const bytes = new Uint8Array(await response.arrayBuffer());
  // Reject HTML (`<`) or JSON (`{`) error responses returned with HTTP 200.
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
  const probeUrl = source.repo_or_url
    .replace("{appid}", "440")
    .replace("{depotid}", "441")
    .replace("{manifestid}", "1")
    .replace("{apikey}", encodeApiKey(source.api_key));
  return pingHead(
    http,
    source.id,
    rewriteGithubUrl(probeUrl, config.github_mirror),
    config,
    (status) => status < 500,
    buildApiAuthHeaders(source),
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

  // Fast path: download branch archive directly from codeload.
  try {
    const zipResponse = await githubGetResilient(
      http,
      `https://codeload.github.com/${repo}/zip/refs/heads/${branch}`,
      config,
      { signal },
    );
    if (zipResponse.status === 404) {
      await drainResponse(zipResponse);
      throw AppError.source(`[${source.name}] HTTP 404 for branch '${branch}'`);
    }
    if (zipResponse.ok) {
      try {
        return await parseZipBytesAsync(
          appId,
          source.id,
          new Uint8Array(await zipResponse.arrayBuffer()),
        );
      } catch {}
    } else {
      await drainResponse(zipResponse);
    }
  } catch (error) {
    if (error instanceof AppError && error.message.includes("HTTP 404")) {
      throw error;
    }
  }

  // Fallback: list git tree and fetch individual manifest/lua/vdf files.
  const treeResponse = await githubGet(
    http,
    `https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`,
    config,
    { signal },
  );
  if (!treeResponse.ok) {
    await drainResponse(treeResponse);
    throw AppError.source(
      `[${source.name}] HTTP ${treeResponse.status} for branch '${branch}'`,
    );
  }

  const treeData = (await treeResponse.json()) as {
    tree?: { path: string; type: string }[];
  };
  const filePaths = (treeData.tree ?? [])
    .filter(
      (entry) =>
        entry.type === "blob" && isManifestZipEntry({ name: entry.path }),
    )
    .map((entry) => entry.path);

  const limit = pLimit(6);
  const entries: Record<string, Uint8Array> = {};
  await Promise.all(
    filePaths.map((filePath) =>
      limit(async () => {
        try {
          const fileResponse = await githubGetResilient(
            http,
            `https://raw.githubusercontent.com/${repo}/${branch}/${filePath}`,
            config,
            { signal },
          );
          if (!fileResponse.ok) {
            await drainResponse(fileResponse);
            return;
          }
          entries[filePath] = new Uint8Array(await fileResponse.arrayBuffer());
        } catch {}
      }),
    ),
  );

  try {
    const bundle = buildBundleFromEntries(appId, source.id, entries);
    if (!bundle.depots.length) throw new Error("empty");
    return bundle;
  } catch {
    throw AppError.source(
      `[${source.name}] No manifest or key files found for AppID ${appId}`,
    );
  }
}

export function pingGithubRepo(
  http: HttpClientPool,
  source: SourceConfig,
  config: AppConfig,
): Promise<ProbeResult> {
  const repo = source.repo_or_url.trim().replace(/^\/+|\/+$/g, "");
  return pingHead(
    http,
    source.id,
    rewriteGithubUrl(`https://github.com/${repo}`, config.github_mirror),
    config,
    (status) => status >= 200 && status < 400,
  );
}
