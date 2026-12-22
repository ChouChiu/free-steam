import { AppError } from "@shared/main/error.ts";
import type { DepotManifest, ManifestBundle } from "@shared/main/manifest.ts";
import {
  drainResponse,
  fetchWithGithubFallback,
  type HttpClientPool,
} from "@shared/main/net.ts";
import {
  fetchSteamcmdAppInfo,
  parseSteamcmdAppInfo,
} from "@shared/steam/steamcmd.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import { isDepotKeysDbSource } from "../shared/sourceClassify.ts";
import type { SourcesRepo } from "./repo.ts";

export { isDepotKeysDbSource };

const DEPOT_KEYS_TTL_MS = 86_400_000;
const syncInFlight = new Map<string, Promise<void>>();
const DEPOT_KEY_PAIR_RE = /"(\d+)"\s*:\s*"([0-9a-fA-F]{64})"/g;

export function* iterDepotKeysJson(
  jsonText: string,
): Generator<[number, string], number, undefined> {
  if (!jsonText.trimStart().startsWith("{")) {
    throw AppError.source("Invalid depotkeys.json root");
  }
  DEPOT_KEY_PAIR_RE.lastIndex = 0;
  let count = 0;
  for (
    let match = DEPOT_KEY_PAIR_RE.exec(jsonText);
    match;
    match = DEPOT_KEY_PAIR_RE.exec(jsonText)
  ) {
    count++;
    yield [Number(match[1]), match[2].toLowerCase()];
  }
  return count;
}

export async function* iterDepotKeysStream(
  body: ReadableStream<Uint8Array>,
  batchSize = 4096,
): AsyncGenerator<[number, string][]> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const pairRe = new RegExp(DEPOT_KEY_PAIR_RE.source, "g");
  let sawObjectRoot = false;
  let buffer = "";
  let batch: [number, string][] = [];

  try {
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done
        ? decoder.decode()
        : value
          ? decoder.decode(value, { stream: true })
          : "";

      if (!sawObjectRoot) {
        const trimmed = buffer.trimStart();
        if (!trimmed) {
          if (done) throw AppError.source("Invalid depotkeys.json root");
          continue;
        }
        if (!trimmed.startsWith("{")) {
          throw AppError.source("Invalid depotkeys.json root");
        }
        sawObjectRoot = true;
      }

      if (buffer) {
        pairRe.lastIndex = 0;
        let lastMatchedEnd = 0;
        for (
          let match = pairRe.exec(buffer);
          match;
          match = pairRe.exec(buffer)
        ) {
          batch.push([Number(match[1]), match[2].toLowerCase()]);
          lastMatchedEnd = match.index + match[0].length;
          if (batch.length >= batchSize) {
            yield batch;
            batch = [];
          }
        }
        buffer = done
          ? ""
          : lastMatchedEnd > 0
            ? buffer.slice(lastMatchedEnd)
            : buffer.length > 128
              ? buffer.slice(-128)
              : buffer;
      }
      if (done) break;
    }
    if (batch.length) yield batch;
  } finally {
    reader.releaseLock();
  }
}

export function parseDepotKeysEntries(jsonText: string): [number, string][] {
  const entries = [...iterDepotKeysJson(jsonText)];
  if (!entries.length) {
    throw AppError.source(
      "depotkeys.json contained no valid depot decryption keys",
    );
  }
  return entries;
}

function parseManifestGid(raw: unknown): string | null {
  if (typeof raw === "string" && /^\d+$/.test(raw.trim())) return raw.trim();
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(Math.trunc(raw));
  }
  return null;
}

function extractPublicDepots(
  depotsObj: Record<string, unknown>,
): [number, string | null][] {
  const result: [number, string | null][] = [];
  for (const [depotIdStr, rawDepot] of Object.entries(depotsObj)) {
    if (!/^\d+$/.test(depotIdStr)) continue;
    const publicManifest = (
      rawDepot as { manifests?: { public?: unknown } } | null
    )?.manifests?.public;
    const gid =
      publicManifest && typeof publicManifest === "object"
        ? parseManifestGid((publicManifest as { gid?: unknown }).gid)
        : parseManifestGid(publicManifest);
    result.push([Number(depotIdStr), gid]);
  }
  return result.sort((a, b) => a[0] - b[0]);
}

export function parseSteamcmdDepots(appId: number, payload: unknown) {
  const info = parseSteamcmdAppInfo(appId, payload);
  return info
    ? {
        depots: extractPublicDepots(info.depots),
        dlcIds: [...new Set(info.dlc_ids)].sort((a, b) => a - b),
      }
    : { depots: [], dlcIds: [] };
}

export async function ensureDepotKeysSynced(
  http: HttpClientPool,
  repo: SourcesRepo,
  sourceId: string,
  url: string,
  config: AppConfig,
  signal?: AbortSignal,
): Promise<void> {
  const meta = repo.getDepotKeyMeta(sourceId);
  if (
    meta &&
    meta.key_count > 0 &&
    Date.now() - meta.updated_at < DEPOT_KEYS_TTL_MS
  ) {
    return;
  }
  const existingSync = syncInFlight.get(sourceId);
  if (existingSync) return existingSync;

  const task = (async () => {
    const headers: Record<string, string> = {};
    if (meta?.key_count) {
      if (meta.etag) headers["If-None-Match"] = meta.etag;
      if (meta.last_modified) headers["If-Modified-Since"] = meta.last_modified;
    }
    const targetUrl = url.trim();
    try {
      const response = await fetchWithGithubFallback(http, targetUrl, config, {
        headers,
        signal,
      });
      if (response.status === 304 && meta?.key_count) {
        await drainResponse(response);
        repo.touchDepotKeyMeta(sourceId, Date.now());
        return;
      }
      if (!response.ok) {
        await drainResponse(response);
        throw AppError.source(`HTTP ${response.status} for ${targetUrl}`);
      }
      const nextMeta = {
        etag: response.headers.get("etag"),
        lastModified: response.headers.get("last-modified"),
        updatedAt: Date.now(),
      };
      const keyCount = response.body
        ? await repo.replaceDepotKeysAsync(
            sourceId,
            iterDepotKeysStream(response.body),
            nextMeta,
          )
        : repo.replaceDepotKeys(
            sourceId,
            iterDepotKeysJson(await response.text()),
            nextMeta,
          );
      if (!keyCount) {
        throw AppError.source(
          "depotkeys.json contained no valid depot decryption keys",
        );
      }
    } catch (error) {
      if (meta?.key_count) return;
      throw error;
    }
  })().finally(() => syncInFlight.delete(sourceId));

  syncInFlight.set(sourceId, task);
  return task;
}

export async function fetchViaDepotKeysDb(
  http: HttpClientPool,
  repo: SourcesRepo,
  source: SourceConfig,
  config: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const [appInfo] = await Promise.all([
    fetchSteamcmdAppInfo(http, config, appId, { useMirror: true, signal }),
    ensureDepotKeysSynced(
      http,
      repo,
      source.id,
      source.repo_or_url,
      config,
      signal,
    ),
  ]);
  if (!appInfo) {
    throw AppError.source(`Failed to fetch SteamCMD info for ${appId}`);
  }

  const publicDepots = extractPublicDepots(appInfo.depots);
  if (!publicDepots.length) {
    throw AppError.source(
      `[${source.name}] SteamCMD returned no depots for AppID ${appId}`,
    );
  }

  const keysByDepotId = repo.getDepotKeysBatch(
    source.id,
    publicDepots.map(([depotId]) => depotId),
  );
  const depots: DepotManifest[] = [];
  for (const [depotId, manifestId] of publicDepots) {
    const decryptionKey = keysByDepotId.get(depotId);
    if (decryptionKey) {
      depots.push({
        depot_id: depotId,
        manifest_id: manifestId,
        decryption_key: decryptionKey,
        manifest_filename: null,
        manifest_bytes: null,
      });
    }
  }
  if (!depots.length) {
    throw AppError.source(
      `[${source.name}] No depot keys found for AppID ${appId}`,
    );
  }

  return {
    app_id: appId,
    source_id: source.id,
    depots,
    dlc_ids: [...new Set(appInfo.dlc_ids)].sort((a, b) => a - b),
    tokens: [],
  };
}
