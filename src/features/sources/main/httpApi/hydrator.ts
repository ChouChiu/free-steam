import { AppError } from "@shared/main/error.ts";
import {
  drainResponse,
  githubGetResilient,
  type HttpClientPool,
  isOfficialGithubUrl,
} from "@shared/main/net.ts";
import type { SourceConfig } from "@shared/types/index.ts";

export function isDepotHydrator(src: SourceConfig): boolean {
  return (
    src.kind === "http_api" &&
    src.repo_or_url.includes("{depotid}") &&
    src.repo_or_url.includes("{manifestid}")
  );
}

export function encodeApiKey(apiKey: string | null | undefined): string {
  const raw = apiKey?.trim() ?? "";
  return raw ? encodeURIComponent(raw) : "";
}

export function buildApiAuthHeaders(src: SourceConfig): Record<string, string> {
  const headers: Record<string, string> = {};
  const key = src.api_key?.trim();
  if (key && !src.repo_or_url.includes("{apikey}")) {
    const lowerUrl = src.repo_or_url.toLowerCase();
    const headerName = lowerUrl.includes("ryuu.lol")
      ? "X-Auth-Key"
      : lowerUrl.includes("manifestdex.com")
        ? "X-Manifestdex-Key"
        : "X-API-Key";
    headers[headerName] = key;
  }
  return headers;
}

export async function fetchDepotManifestBytes(
  http: HttpClientPool,
  cfg: import("@shared/types/index.ts").AppConfig,
  src: SourceConfig,
  depotId: number,
  manifestId: string,
): Promise<Uint8Array> {
  const encodedKey = encodeApiKey(src.api_key);
  const url = src.repo_or_url
    .replace("{depotid}", String(depotId))
    .replace("{manifestid}", manifestId)
    .replace("{apikey}", encodedKey);

  const headers = buildApiAuthHeaders(src);
  const resp = isOfficialGithubUrl(url)
    ? await githubGetResilient(http, url, cfg, { headers })
    : await http.request(url, cfg, { headers });
  if (!resp.ok) {
    await drainResponse(resp);
    throw AppError.source(
      `[${src.name}] HTTP ${resp.status} for depot ${depotId}/${manifestId}`,
    );
  }
  const bytes = new Uint8Array(await resp.arrayBuffer());
  if (bytes.byteLength === 0 || bytes[0] === 0x3c || bytes[0] === 0x7b) {
    throw AppError.source(
      `[${src.name}] Invalid .manifest payload for depot ${depotId}/${manifestId}`,
    );
  }
  return bytes;
}
