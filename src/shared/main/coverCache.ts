import fsp from "node:fs/promises";
import path from "node:path";
import { steamHeaderUrl } from "../steam/smartQuery.ts";
import { createLimiter } from "./concurrency.ts";
import { AppError } from "./error.ts";
import { writeFileAtomicAsync } from "./fs.ts";
import { TtlLruCache } from "./lru.ts";
import { drainResponse, type HttpClientPool } from "./net.ts";

const MAX_COVER_BYTES = 10 * 1024 * 1024;
const MAX_DISK_CACHE_BYTES = 50 * 1024 * 1024;
const MAX_DISK_CACHE_FILES = 1500;
const MEMORY_IDLE_CLEAR_MS = 300_000;
const PRUNE_EVERY_N_WRITES = 64;

export class CoverCache {
  readonly dir: string;
  private readonly memoryCache = new TtlLruCache<number, Uint8Array>({
    maxSize: 4 * 1024 * 1024,
    sizeCalculation: (bytes) => bytes.byteLength,
    ttl: 300_000,
  });
  private readonly missingIds = new TtlLruCache<number, true>({
    max: 512,
    ttl: 300_000,
  });
  private readonly downloadLimit = createLimiter(8);
  private readonly inFlight = new Map<number, Promise<Uint8Array>>();
  private writesSincePrune = 0;
  private pruning = false;
  private dirEnsured = false;
  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(dir: string) {
    this.dir = dir;
  }

  filePath(appId: number): string {
    return path.join(this.dir, `${appId}.jpg`);
  }

  private clearIdleTimer(): void {
    if (this.idleTimer) {
      clearTimeout(this.idleTimer);
      this.idleTimer = null;
    }
  }

  clearMemory(): void {
    this.clearIdleTimer();
    this.memoryCache.clear();
    this.missingIds.clear();
  }

  async getOrFetch(
    appId: number,
    http: HttpClientPool,
    proxyUrl: string | null,
  ): Promise<Uint8Array> {
    this.clearIdleTimer();
    this.idleTimer = setTimeout(() => {
      this.memoryCache.clear();
      this.idleTimer = null;
    }, MEMORY_IDLE_CLEAR_MS);
    this.idleTimer.unref?.();

    const cached = this.memoryCache.get(appId);
    if (cached) return cached;
    if (this.missingIds.has(appId)) {
      throw AppError.notFound(`Steam cover cached miss for ${appId}`);
    }

    const existing = this.inFlight.get(appId);
    if (existing) return existing;

    const task = (async () => {
      const targetPath = this.filePath(appId);
      const onDisk = await fsp.readFile(targetPath).catch(() => null);
      if (onDisk?.byteLength) {
        this.memoryCache.set(appId, onDisk);
        return onDisk;
      }
      return this.downloadLimit(() =>
        this.fetchAndPersist(appId, targetPath, http, proxyUrl),
      );
    })().finally(() => this.inFlight.delete(appId));

    this.inFlight.set(appId, task);
    return task;
  }

  private async fetchAndPersist(
    appId: number,
    targetPath: string,
    http: HttpClientPool,
    proxyUrl: string | null,
  ): Promise<Uint8Array> {
    const response = await http.requestWithProxy(
      steamHeaderUrl(appId),
      proxyUrl,
    );
    if (!response.ok) {
      await drainResponse(response);
      if (response.status === 404 || response.status === 410) {
        this.missingIds.set(appId, true);
      }
      throw AppError.notFound(
        `Steam cover HTTP ${response.status} for ${appId}`,
      );
    }

    const contentLength = Number(response.headers.get("content-length"));
    if (Number.isFinite(contentLength) && contentLength > MAX_COVER_BYTES) {
      await drainResponse(response);
      throw AppError.source(
        `Cover payload too large (${contentLength} bytes) for ${appId}`,
      );
    }

    const bytes = await readBoundedBody(response, MAX_COVER_BYTES, appId);
    this.memoryCache.set(appId, bytes);
    this.persistToDisk(targetPath, bytes);
    return bytes;
  }

  private persistToDisk(targetPath: string, bytes: Uint8Array): void {
    void (async () => {
      if (!this.dirEnsured) {
        await fsp.mkdir(this.dir, { recursive: true });
        this.dirEnsured = true;
      }
      await writeFileAtomicAsync(targetPath, bytes, { ensureDir: false });
      if (++this.writesSincePrune >= PRUNE_EVERY_N_WRITES && !this.pruning) {
        this.writesSincePrune = 0;
        this.pruning = true;
        await pruneDirAsync(
          this.dir,
          MAX_DISK_CACHE_BYTES,
          MAX_DISK_CACHE_FILES,
        ).finally(() => {
          this.pruning = false;
        });
      }
    })().catch(() => {
      this.dirEnsured = false;
    });
  }
}

async function readBoundedBody(
  response: Response,
  maxBytes: number,
  appId: number,
): Promise<Uint8Array> {
  if (!response.body) {
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (!bytes.byteLength || bytes.byteLength > maxBytes) {
      throw AppError.source(
        `Invalid cover payload size (${bytes.byteLength} bytes) for ${appId}`,
      );
    }
    return bytes;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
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

  if (!totalBytes) throw AppError.source(`Empty cover payload for ${appId}`);
  return chunks.length === 1 ? chunks[0] : Buffer.concat(chunks, totalBytes);
}

export async function pruneDirAsync(
  dir: string,
  maxBytes: number,
  maxFiles: number,
): Promise<void> {
  const names = await fsp.readdir(dir).catch(() => null);
  if (!names) return;

  const statLimit = createLimiter(16);
  const entries: { filePath: string; size: number; mtimeMs: number }[] = [];
  let totalBytes = 0;

  await Promise.all(
    names.map((name) =>
      statLimit(async () => {
        const filePath = path.join(dir, name);
        const stat = await fsp.stat(filePath).catch(() => null);
        if (!stat?.isFile()) return;
        totalBytes += stat.size;
        entries.push({ filePath, size: stat.size, mtimeMs: stat.mtimeMs });
      }),
    ),
  );

  if (totalBytes <= maxBytes && entries.length <= maxFiles) return;
  entries.sort((a, b) => a.mtimeMs - b.mtimeMs);

  let remainingFiles = entries.length;
  for (const entry of entries) {
    if (totalBytes <= maxBytes && remainingFiles <= maxFiles) break;
    const removed = await fsp.unlink(entry.filePath).then(
      () => true,
      () => false,
    );
    if (removed) {
      totalBytes = Math.max(0, totalBytes - entry.size);
      remainingFiles--;
    }
  }
}
