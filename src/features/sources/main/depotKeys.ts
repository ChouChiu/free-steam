import type { AppDatabase } from "@shared/main/db.ts";
import { AppError } from "@shared/main/error.ts";
import type { DepotManifest, ManifestBundle } from "@shared/main/manifest.ts";
import {
  drainResponse,
  githubGetResilient,
  type HttpClientPool,
  isOfficialGithubUrl,
} from "@shared/main/net.ts";
import {
  fetchSteamcmdRaw,
  parseDlcCsv,
  parseSteamcmdAppObject,
} from "@shared/steam/steamcmd.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";

const SYNC_TTL_MS = 86_400_000;
const inflightSyncs = new Map<string, Promise<void>>();

export function isDepotKeysDbSource(src: SourceConfig): boolean {
  return (
    src.kind === "http_api" &&
    src.repo_or_url.trim().toLowerCase().endsWith("depotkeys.json")
  );
}

const RE_DEPOT_KEY_PAIR = /"(\d+)"\s*:\s*"([0-9a-fA-F]{64})"/g;
const STREAM_CARRY_TAIL = 128;

/**
 * Zero-object streaming generator scanning depotkeys.json directly without
 * building a ~40MB intermediate JSON.parse + Object.entries graph.
 */
export function* iterDepotKeysJson(
  text: string,
): Generator<[number, string], number, undefined> {
  const start = text.trimStart();
  if (!start.startsWith("{")) {
    throw AppError.source("Invalid depotkeys.json root");
  }
  RE_DEPOT_KEY_PAIR.lastIndex = 0;
  let count = 0;
  for (
    let match = RE_DEPOT_KEY_PAIR.exec(text);
    match !== null;
    match = RE_DEPOT_KEY_PAIR.exec(text)
  ) {
    count += 1;
    yield [Number(match[1]), match[2].toLowerCase()];
  }
  return count;
}

/**
 * Chunked ReadableStream scanner yielding bounded batches so multi-tens-of-MB
 * depotkeys.json files never allocate a full response string in V8 heap.
 */
export async function* iterDepotKeysStream(
  body: ReadableStream<Uint8Array>,
  batchSize = 4096,
): AsyncGenerator<Array<[number, string]>> {
  const reader = body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const pairRe = new RegExp(RE_DEPOT_KEY_PAIR.source, "g");
  let sawRoot = false;
  let buffer = "";
  let batch: Array<[number, string]> = [];

  const checkRoot = (text: string): boolean => {
    const trimmed = text.trimStart();
    if (trimmed.length === 0) return false;
    if (!trimmed.startsWith("{")) {
      throw AppError.source("Invalid depotkeys.json root");
    }
    return true;
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      const decoded = done
        ? decoder.decode()
        : value
          ? decoder.decode(value, { stream: true })
          : "";
      if (decoded) buffer += decoded;

      if (!sawRoot) {
        sawRoot = checkRoot(buffer);
        if (!sawRoot) {
          if (done) throw AppError.source("Invalid depotkeys.json root");
          continue;
        }
      }

      if (buffer.length > 0) {
        pairRe.lastIndex = 0;
        let lastConsumed = 0;
        for (
          let match = pairRe.exec(buffer);
          match !== null;
          match = pairRe.exec(buffer)
        ) {
          batch.push([Number(match[1]), match[2].toLowerCase()]);
          lastConsumed = match.index + match[0].length;
          if (batch.length >= batchSize) {
            yield batch;
            batch = [];
          }
        }
        if (done) {
          buffer = "";
        } else if (lastConsumed > 0) {
          buffer = buffer.slice(lastConsumed);
        } else if (buffer.length > STREAM_CARRY_TAIL) {
          buffer = buffer.slice(-STREAM_CARRY_TAIL);
        }
      }

      if (done) break;
    }

    if (batch.length > 0) {
      yield batch;
    }
  } finally {
    reader.releaseLock();
  }
}

export function parseDepotKeysEntries(text: string): Array<[number, string]> {
  const out = Array.from(iterDepotKeysJson(text));
  if (out.length === 0) {
    throw AppError.source(
      "depotkeys.json contained no valid depot decryption keys",
    );
  }
  return out;
}

function valueAsGidString(val: unknown): string | null {
  if (typeof val === "string") {
    const trimmed = val.trim();
    return /^\d+$/.test(trimmed) ? trimmed : null;
  }
  if (typeof val === "number" && Number.isFinite(val)) {
    return String(Math.trunc(val));
  }
  return null;
}

export function parseSteamcmdDepots(
  appId: number,
  payload: unknown,
): { depots: Array<[number, string | null]>; dlcIds: number[] } {
  const appNode = parseSteamcmdAppObject(appId, payload) as {
    depots?: Record<string, { manifests?: { public?: unknown } }>;
    extended?: { listofdlc?: string };
  } | null;
  if (!appNode) return { depots: [], dlcIds: [] };

  const depots: Array<[number, string | null]> = [];
  if (appNode.depots && typeof appNode.depots === "object") {
    for (const [depotKey, entry] of Object.entries(appNode.depots)) {
      if (!/^\d+$/.test(depotKey)) continue;
      const pub = entry?.manifests?.public;
      const gid =
        pub && typeof pub === "object"
          ? valueAsGidString((pub as { gid?: unknown }).gid)
          : valueAsGidString(pub);
      depots.push([Number(depotKey), gid]);
    }
    depots.sort((a, b) => a[0] - b[0]);
  }

  const dlcSet = new Set<number>();
  for (const id of parseDlcCsv(appNode.extended?.listofdlc)) {
    if (id !== appId) dlcSet.add(id);
  }

  return { depots, dlcIds: Array.from(dlcSet).sort((a, b) => a - b) };
}

/**
 * Syncs depotkeys.json directly into SQLite `depot_keys WITHOUT ROWID` using
 * ETag / If-Modified-Since conditional requests (0 MB persistent V8 heap).
 */
export async function ensureDepotKeysSynced(
  http: HttpClientPool,
  db: AppDatabase,
  sourceId: string,
  url: string,
  cfg: AppConfig,
  signal?: AbortSignal,
): Promise<void> {
  const meta = db.getDepotKeyMeta(sourceId);
  const now = Date.now();
  if (meta && meta.key_count > 0 && now - meta.updated_at < SYNC_TTL_MS) {
    return;
  }

  const existing = inflightSyncs.get(sourceId);
  if (existing) return existing;

  const task = (async () => {
    const headers: Record<string, string> = {};
    if (meta?.key_count) {
      if (meta.etag) headers["If-None-Match"] = meta.etag;
      if (meta.last_modified) {
        headers["If-Modified-Since"] = meta.last_modified;
      }
    }

    const trimmedUrl = url.trim();
    try {
      const resp = isOfficialGithubUrl(trimmedUrl)
        ? await githubGetResilient(http, trimmedUrl, cfg, { headers, signal })
        : await http.request(trimmedUrl, cfg, { headers, signal });

      if (resp.status === 304 && meta && meta.key_count > 0) {
        await drainResponse(resp);
        db.touchDepotKeyMeta(sourceId, Date.now());
        return;
      }
      if (!resp.ok) {
        await drainResponse(resp);
        throw AppError.source(`HTTP ${resp.status} for ${trimmedUrl}`);
      }
      const metaPayload = {
        etag: resp.headers.get("etag"),
        lastModified: resp.headers.get("last-modified"),
        updatedAt: Date.now(),
      };
      const inserted = resp.body
        ? await db.replaceDepotKeysAsync(
            sourceId,
            iterDepotKeysStream(resp.body),
            metaPayload,
          )
        : db.replaceDepotKeys(
            sourceId,
            iterDepotKeysJson(await resp.text()),
            metaPayload,
          );
      if (inserted === 0) {
        throw AppError.source(
          "depotkeys.json contained no valid depot decryption keys",
        );
      }
    } catch (err) {
      // Allow stale SQLite index when offline/rate-limited
      if (meta && meta.key_count > 0) return;
      throw err;
    }
  })().finally(() => {
    inflightSyncs.delete(sourceId);
  });

  inflightSyncs.set(sourceId, task);
  return task;
}

export async function fetchViaDepotKeysDb(
  http: HttpClientPool,
  db: AppDatabase,
  src: SourceConfig,
  cfg: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const [infoJson] = await Promise.all([
    fetchSteamcmdRaw(http, cfg, appId, { useMirror: true, signal }),
    ensureDepotKeysSynced(http, db, src.id, src.repo_or_url, cfg, signal),
  ]);
  if (!infoJson) {
    throw AppError.source(`Failed to fetch SteamCMD info for ${appId}`);
  }
  const { depots: steamcmdDepots, dlcIds } = parseSteamcmdDepots(
    appId,
    infoJson,
  );
  if (steamcmdDepots.length === 0) {
    throw AppError.source(
      `[${src.name}] SteamCMD returned no depots for AppID ${appId}`,
    );
  }

  const keyMap = db.getDepotKeysBatch(
    src.id,
    steamcmdDepots.map(([id]) => id),
  );
  const depots: DepotManifest[] = [];
  for (const [depotId, manifestId] of steamcmdDepots) {
    const key = keyMap.get(depotId);
    if (key) {
      depots.push({
        depot_id: depotId,
        manifest_id: manifestId,
        decryption_key: key,
        manifest_filename: null,
        manifest_bytes: null,
      });
    }
  }

  if (depots.length === 0) {
    throw AppError.source(
      `[${src.name}] No depot keys found for AppID ${appId}`,
    );
  }

  return {
    app_id: appId,
    source_id: src.id,
    depots,
    dlc_ids: dlcIds,
    tokens: [],
  };
}
