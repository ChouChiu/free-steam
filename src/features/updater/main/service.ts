import fs from "node:fs/promises";
import path from "node:path";
import { writeFileAtomicAsync } from "@shared/main/fs.ts";
import { fetchWithGithubFallback } from "@shared/main/githubNet.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import { defaultUpdateCacheDir } from "@shared/main/paths.ts";
import { drainResponse } from "@shared/main/response.ts";
import { isNewerVersion } from "@shared/main/semver.ts";
import type { AppConfig, AppUpdateState } from "@shared/types/index.ts";
import {
  detectIncrementalCapability,
  spawnApplyHelper,
  type UpdateRuntimeEnv,
} from "./applyScript.ts";
import {
  MAX_ASAR_COMPRESSED_BYTES,
  verifyAndDecompressAsar,
} from "./asarVerify.ts";
import {
  type AppUpdateManifest,
  getAsarDownloadUrl,
  getLatestManifestUrl,
  getLatestReleaseApiUrl,
  getReleasePageUrl,
  normalizeTagVersion,
  parseAppUpdateManifest,
} from "./manifest.ts";

export interface AppUpdaterDeps {
  http: HttpClientPool;
  configRef: () => Readonly<AppConfig>;
  emitState: (state: AppUpdateState) => void;
  env: UpdateRuntimeEnv;
  cacheDir?: string;
  quitApp: () => void;
  spawnHelper?: typeof spawnApplyHelper;
}

export class AppUpdaterService {
  private state: AppUpdateState;
  private pendingManifest: AppUpdateManifest | null = null;
  private stagedAsarPath: string | null = null;
  private activeCheck: Promise<AppUpdateState> | null = null;
  private activeDownload: Promise<AppUpdateState> | null = null;
  private silentTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly cacheDir: string;
  private readonly spawnHelper: typeof spawnApplyHelper;

  constructor(private readonly deps: AppUpdaterDeps) {
    this.cacheDir = deps.cacheDir ?? defaultUpdateCacheDir();
    this.spawnHelper = deps.spawnHelper ?? spawnApplyHelper;
    this.state = {
      status: "idle",
      current_version: deps.env.appVersion,
      latest_version: null,
      mode: null,
      fallback_reason: null,
      download_bytes: 0,
      total_bytes: null,
      progress: 0,
      release_url: null,
      checked_at: null,
      error: null,
    };
  }

  getState(): AppUpdateState {
    return { ...this.state };
  }

  private setState(patch: Partial<AppUpdateState>): AppUpdateState {
    this.state = { ...this.state, ...patch };
    const snapshot = this.getState();
    this.deps.emitState(snapshot);
    return snapshot;
  }

  scheduleSilentCheck(delayMs = 5_000): void {
    if (this.silentTimer) clearTimeout(this.silentTimer);
    this.silentTimer = setTimeout(() => {
      this.silentTimer = null;
      void this.check({ silent: true });
    }, delayMs);
    this.silentTimer.unref?.();
  }

  dispose(): void {
    if (this.silentTimer) {
      clearTimeout(this.silentTimer);
      this.silentTimer = null;
    }
  }

  async check(options: { silent?: boolean } = {}): Promise<AppUpdateState> {
    if (this.activeCheck) return this.activeCheck;
    if (
      this.state.status === "downloading" ||
      this.state.status === "downloaded"
    ) {
      return this.getState();
    }

    const run = this.runCheck(Boolean(options.silent)).finally(() => {
      this.activeCheck = null;
    });
    this.activeCheck = run;
    return run;
  }

  private async runCheck(silent: boolean): Promise<AppUpdateState> {
    if (!silent) {
      this.setState({ status: "checking", error: null });
    }
    const config = this.deps.configRef();
    const now = Date.now();

    try {
      const manifestRes = await fetchWithGithubFallback(
        this.deps.http,
        getLatestManifestUrl(),
        config,
        { timeoutMs: 12_000 },
      );

      if (manifestRes.status === 404) {
        await drainResponse(manifestRes);
        return await this.checkFallbackReleaseApi(config, now);
      }

      if (!manifestRes.ok) {
        await drainResponse(manifestRes);
        throw new Error(`HTTP ${manifestRes.status}`);
      }

      const manifest = parseAppUpdateManifest(await manifestRes.json());
      const latestVersion = normalizeTagVersion(manifest.version);
      const releaseUrl = getReleasePageUrl(latestVersion);

      if (!isNewerVersion(this.deps.env.appVersion, latestVersion)) {
        this.pendingManifest = null;
        return this.setState({
          status: "up_to_date",
          latest_version: latestVersion,
          mode: null,
          fallback_reason: null,
          download_bytes: 0,
          total_bytes: null,
          progress: 0,
          release_url: releaseUrl,
          checked_at: now,
          error: null,
        });
      }

      if (manifest.electronVersion !== this.deps.env.electronVersion) {
        this.pendingManifest = null;
        return this.setState({
          status: "available",
          latest_version: latestVersion,
          mode: "full",
          fallback_reason: "electron_mismatch",
          download_bytes: 0,
          total_bytes: null,
          progress: 0,
          release_url: releaseUrl,
          checked_at: now,
          error: null,
        });
      }

      const capability = await detectIncrementalCapability(this.deps.env);
      if (!capability.canApply) {
        this.pendingManifest = null;
        return this.setState({
          status: "available",
          latest_version: latestVersion,
          mode: "full",
          fallback_reason: capability.reason,
          download_bytes: 0,
          total_bytes: manifest.asar.size,
          progress: 0,
          release_url: releaseUrl,
          checked_at: now,
          error: null,
        });
      }

      this.pendingManifest = manifest;
      return this.setState({
        status: "available",
        latest_version: latestVersion,
        mode: "incremental",
        fallback_reason: null,
        download_bytes: 0,
        total_bytes: manifest.asar.size,
        progress: 0,
        release_url: releaseUrl,
        checked_at: now,
        error: null,
      });
    } catch (error) {
      if (silent) {
        return this.getState();
      }
      const message = error instanceof Error ? error.message : String(error);
      return this.setState({
        status: "error",
        checked_at: now,
        error: message,
      });
    }
  }

  private async checkFallbackReleaseApi(
    config: Readonly<AppConfig>,
    now: number,
  ): Promise<AppUpdateState> {
    const res = await fetchWithGithubFallback(
      this.deps.http,
      getLatestReleaseApiUrl(),
      config,
      { timeoutMs: 12_000 },
    );

    if (res.status === 404) {
      await drainResponse(res);
      this.pendingManifest = null;
      return this.setState({
        status: "up_to_date",
        latest_version: this.deps.env.appVersion,
        mode: null,
        fallback_reason: null,
        download_bytes: 0,
        total_bytes: null,
        progress: 0,
        release_url: null,
        checked_at: now,
        error: null,
      });
    }

    if (!res.ok) {
      await drainResponse(res);
      throw new Error(`HTTP ${res.status}`);
    }

    const payload = (await res.json()) as {
      tag_name?: string;
      html_url?: string;
    };
    const latestVersion = normalizeTagVersion(payload.tag_name ?? "");
    const releaseUrl =
      payload.html_url ||
      (latestVersion ? getReleasePageUrl(latestVersion) : null);

    this.pendingManifest = null;
    if (
      !latestVersion ||
      !isNewerVersion(this.deps.env.appVersion, latestVersion)
    ) {
      return this.setState({
        status: "up_to_date",
        latest_version: latestVersion || this.deps.env.appVersion,
        mode: null,
        fallback_reason: null,
        download_bytes: 0,
        total_bytes: null,
        progress: 0,
        release_url: releaseUrl,
        checked_at: now,
        error: null,
      });
    }

    return this.setState({
      status: "available",
      latest_version: latestVersion,
      mode: "full",
      fallback_reason: "no_incremental_asset",
      download_bytes: 0,
      total_bytes: null,
      progress: 0,
      release_url: releaseUrl,
      checked_at: now,
      error: null,
    });
  }

  async download(): Promise<AppUpdateState> {
    if (this.activeDownload) return this.activeDownload;
    if (this.state.status === "downloaded" && this.stagedAsarPath) {
      return this.getState();
    }
    const manifest = this.pendingManifest;
    if (!manifest || this.state.mode !== "incremental") {
      throw new Error("No incremental update available to download");
    }

    const run = this.runDownload(manifest).finally(() => {
      this.activeDownload = null;
    });
    this.activeDownload = run;
    return run;
  }

  private async runDownload(
    manifest: AppUpdateManifest,
  ): Promise<AppUpdateState> {
    const config = this.deps.configRef();
    const expectedTotal = manifest.asar.size;
    if (expectedTotal > MAX_ASAR_COMPRESSED_BYTES) {
      return this.setState({
        status: "error",
        error: "Incremental update package exceeds maximum allowed size",
      });
    }

    this.setState({
      status: "downloading",
      download_bytes: 0,
      total_bytes: expectedTotal,
      progress: 0,
      error: null,
    });

    try {
      const url = getAsarDownloadUrl(manifest.version, manifest.asar.file);
      const res = await fetchWithGithubFallback(this.deps.http, url, config, {
        timeoutMs: 120_000,
      });
      if (!res.ok) {
        await drainResponse(res);
        throw new Error(`HTTP ${res.status}`);
      }

      const compressed = await this.readResponseWithProgress(
        res,
        expectedTotal,
      );
      const rawAsar = await verifyAndDecompressAsar(compressed, manifest.asar);

      const cleanVersion = normalizeTagVersion(manifest.version).replace(
        /[^A-Za-z0-9._-]/g,
        "_",
      );
      const stagePath = path.join(this.cacheDir, `app-${cleanVersion}.stage`);
      await writeFileAtomicAsync(stagePath, rawAsar);
      this.stagedAsarPath = stagePath;

      return this.setState({
        status: "downloaded",
        download_bytes: expectedTotal,
        total_bytes: expectedTotal,
        progress: 100,
        error: null,
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return this.setState({
        status: "error",
        error: message,
      });
    }
  }

  private async readResponseWithProgress(
    res: Response,
    expectedTotal: number,
  ): Promise<Buffer> {
    if (!res.body) {
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > MAX_ASAR_COMPRESSED_BYTES) {
        throw new Error("Downloaded update exceeds size limit");
      }
      return buf;
    }

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let received = 0;
    let lastEmittedAt = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value?.byteLength) continue;
      received += value.byteLength;
      if (received > MAX_ASAR_COMPRESSED_BYTES) {
        await reader.cancel().catch(() => {});
        throw new Error("Downloaded update exceeds size limit");
      }
      chunks.push(value);
      const now = Date.now();
      if (now - lastEmittedAt >= 120 || received >= expectedTotal) {
        lastEmittedAt = now;
        const progress =
          expectedTotal > 0
            ? Math.min(99, Math.floor((received / expectedTotal) * 100))
            : 0;
        this.setState({
          download_bytes: received,
          total_bytes: expectedTotal,
          progress,
        });
      }
    }

    return Buffer.concat(chunks, received);
  }

  async apply(): Promise<void> {
    if (this.state.status !== "downloaded" || !this.stagedAsarPath) {
      throw new Error("No downloaded update ready to apply");
    }
    const stat = await fs.stat(this.stagedAsarPath).catch(() => null);
    if (!stat?.isFile()) {
      throw new Error("Staged update file is missing");
    }
    await this.spawnHelper({
      env: this.deps.env,
      stagedAsarPath: this.stagedAsarPath,
      cacheDir: this.cacheDir,
    });
    this.deps.quitApp();
  }
}
