import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { LRUCache } from "lru-cache";
import pLimit from "p-limit";
import { steamHeaderUrl } from "../steam/urls.ts";
import { AppError } from "./error.ts";
import { writeFileAtomicAsync } from "./fs.ts";
import type { HttpClientPool } from "./net.ts";

const MAX_COVER_BYTES = 10 * 1024 * 1024;
const MAX_CACHE_BYTES = 50 * 1024 * 1024;
const MAX_CACHE_FILES = 1500;
const MEMORY_CACHE_MAX_BYTES = 8 * 1024 * 1024;
const MEMORY_CACHE_TTL_MS = 10 * 60 * 1000;
const FAILED_CACHE_MAX = 512;
const FAILED_CACHE_TTL_MS = 5 * 60 * 1000;
const FETCH_CONCURRENCY = 8;
const IDLE_SHRINK_MS = 5 * 60 * 1000;
const PRUNE_CHECK_INTERVAL = 64;
const PRUNE_STAT_CONCURRENCY = 16;

export class CoverCache {
  readonly dir: string;
  private readonly memCache: LRUCache<number, Uint8Array>;
  private readonly failedCache: LRUCache<number, true>;
  private readonly fetchLimit = pLimit(FETCH_CONCURRENCY);
  private readonly inflight = new Map<number, Promise<Uint8Array>>();
  private writesSincePrune = 0;
  private pruning = false;
  private dirReady = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(dir: string) {
    this.dir = dir;
    this.memCache = new LRUCache<number, Uint8Array>({
      maxSize: MEMORY_CACHE_MAX_BYTES,
      sizeCalculation: (bytes) => bytes.byteLength,
      ttl: MEMORY_CACHE_TTL_MS,
    });
    this.failedCache = new LRUCache<number, true>({
      max: FAILED_CACHE_MAX,
      ttl: FAILED_CACHE_TTL_MS,
    });
  }

  filePath(appId: number): string {
    return path.join(this.dir, `${appId}.jpg`);
  }

  private scheduleIdleShrink(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.memCache.clear();
      this.idleTimer = null;
    }, IDLE_SHRINK_MS);
    this.idleTimer.unref?.();
  }

  clearMemory(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
    this.memCache.clear();
    this.failedCache.clear();
  }

  async getOrFetch(
    appId: number,
    http: HttpClientPool,
    proxyUrl: string | null,
  ): Promise<Uint8Array> {
    this.scheduleIdleShrink();
    const memHit = this.memCache.get(appId);
    if (memHit) return memHit;

    if (this.failedCache.has(appId)) {
      throw AppError.notFound(`Steam cover cached miss for ${appId}`);
    }

    const existing = this.inflight.get(appId);
    if (existing) return existing;

    const task = this.loadOrFetch(appId, http, proxyUrl).finally(() => {
      this.inflight.delete(appId);
    });
    this.inflight.set(appId, task);
    return task;
  }

  private async loadOrFetch(
    appId: number,
    http: HttpClientPool,
    proxyUrl: string | null,
  ): Promise<Uint8Array> {
    const target = this.filePath(appId);
    try {
      const cached = await fsp.readFile(target);
      if (cached.byteLength > 0) {
        this.memCache.set(appId, cached);
        return cached;
      }
    } catch {
      // Cache miss
    }
    return this.fetchLimit(() =>
      this.fetchAndStore(appId, target, http, proxyUrl),
    );
  }

  private async ensureDir(): Promise<void> {
    if (this.dirReady) return;
    await fsp.mkdir(this.dir, { recursive: true });
    this.dirReady = true;
  }

  private async fetchAndStore(
    appId: number,
    target: string,
    http: HttpClientPool,
    proxyUrl: string | null,
  ): Promise<Uint8Array> {
    const resp = await http.requestWithProxy(steamHeaderUrl(appId), proxyUrl);
    if (!resp.ok) {
      await resp.body?.cancel().catch(() => {});
      if (resp.status === 404 || resp.status === 410) {
        this.failedCache.set(appId, true);
      }
      throw AppError.notFound(`Steam cover HTTP ${resp.status} for ${appId}`);
    }

    const contentLengthHeader = resp.headers.get("content-length");
    if (contentLengthHeader) {
      const expected = Number(contentLengthHeader);
      if (Number.isFinite(expected) && expected > MAX_COVER_BYTES) {
        await resp.body?.cancel().catch(() => {});
        throw AppError.source(
          `Cover payload too large (${expected} bytes) for ${appId}`,
        );
      }
    }

    const bytes = await readResponseWithLimit(resp, MAX_COVER_BYTES, appId);
    this.memCache.set(appId, bytes);

    void this.ensureDir()
      .then(() => writeFileAtomicAsync(target, bytes, { ensureDir: false }))
      .then(() => {
        this.writesSincePrune += 1;
        if (this.writesSincePrune >= PRUNE_CHECK_INTERVAL && !this.pruning) {
          this.writesSincePrune = 0;
          this.pruning = true;
          void pruneDirAsync(
            this.dir,
            MAX_CACHE_BYTES,
            MAX_CACHE_FILES,
          ).finally(() => {
            this.pruning = false;
          });
        }
      })
      .catch(() => {
        this.dirReady = false;
      });

    return bytes;
  }
}

async function readResponseWithLimit(
  resp: Response,
  maxBytes: number,
  appId: number,
): Promise<Uint8Array> {
  if (!resp.body) {
    const buf = new Uint8Array(await resp.arrayBuffer());
    if (buf.byteLength === 0 || buf.byteLength > maxBytes) {
      throw AppError.source(
        `Invalid cover payload size (${buf.byteLength} bytes) for ${appId}`,
      );
    }
    return buf;
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw AppError.source(
          `Cover payload exceeded ${maxBytes} bytes for ${appId}`,
        );
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  if (total === 0) throw AppError.source(`Empty cover payload for ${appId}`);
  if (chunks.length === 1) return chunks[0];

  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

export async function pruneDirAsync(
  dir: string,
  maxBytes: number,
  maxFiles: number,
): Promise<void> {
  if (!fs.existsSync(dir)) return;
  let names: string[];
  try {
    names = await fsp.readdir(dir);
  } catch {
    return;
  }

  const limit = pLimit(PRUNE_STAT_CONCURRENCY);
  const entries: Array<{ path: string; size: number; mtimeMs: number }> = [];
  let totalBytes = 0;

  await Promise.all(
    names.map((name) =>
      limit(async () => {
        const full = path.join(dir, name);
        try {
          const stat = await fsp.stat(full);
          if (!stat.isFile()) return;
          totalBytes += stat.size;
          entries.push({ path: full, size: stat.size, mtimeMs: stat.mtimeMs });
        } catch {
          // Ignore vanishing files
        }
      }),
    ),
  );

  if (totalBytes <= maxBytes && entries.length <= maxFiles) return;

  entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
  let count = entries.length;
  for (const entry of entries) {
    if (totalBytes <= maxBytes && count <= maxFiles) break;
    try {
      await fsp.unlink(entry.path);
      totalBytes = Math.max(0, totalBytes - entry.size);
      count = Math.max(0, count - 1);
    } catch {
      // Ignore removal errors
    }
  }
}
