import { afterEach, describe, expect, it } from "bun:test";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig, AppUpdateState } from "@shared/types/index.ts";
import {
  buildPosixApplyScript,
  buildWindowsApplyScript,
  detectIncrementalCapability,
  type UpdateRuntimeEnv,
} from "./applyScript.ts";
import { sha512Base64, verifyAndDecompressAsar } from "./asarVerify.ts";
import { type AppUpdateManifest, parseAppUpdateManifest } from "./manifest.ts";
import { AppUpdaterService } from "./service.ts";

const tempDirs: string[] = [];

afterEach(async () => {
  await Promise.all(
    tempDirs
      .splice(0)
      .map((dir) => fs.rm(dir, { recursive: true, force: true })),
  );
});

async function makeTempDir(prefix: string): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function createFakeAsarBytes(): Buffer {
  const headerJson = Buffer.from(
    JSON.stringify({ files: { "package.json": { size: 2, offset: "0" } } }),
    "utf8",
  );
  const buf = Buffer.alloc(16 + headerJson.length + 2);
  buf.writeUInt32LE(4, 0);
  buf.writeUInt32LE(8 + headerJson.length, 4);
  buf.writeUInt32LE(4 + headerJson.length, 8);
  buf.writeUInt32LE(headerJson.length, 12);
  headerJson.copy(buf, 16);
  buf.write("{}", 16 + headerJson.length);
  return buf;
}

function createValidManifest(
  rawAsar: Buffer,
  overrides: Partial<AppUpdateManifest> = {},
): { manifest: AppUpdateManifest; compressed: Buffer } {
  const compressed = gzipSync(rawAsar, { level: 9 });
  const version = overrides.version ?? "1.1.0";
  const manifest: AppUpdateManifest = {
    schemaVersion: 1,
    version,
    electronVersion: overrides.electronVersion ?? "45.8.2",
    asar: {
      file: `app-update-${version}.asar.gz`,
      compression: "gzip",
      size: compressed.length,
      sha512: sha512Base64(compressed),
      uncompressedSize: rawAsar.length,
      uncompressedSha512: sha512Base64(rawAsar),
    },
    ...overrides,
  };
  return { manifest, compressed };
}

const BASE_CONFIG: AppConfig = {
  active_backend: "slsteam_moon",
  steam_path_override: null,
  greenluma_dir: null,
  export_dir: null,
  proxy_url: null,
  github_mirror: null,
  github_token: null,
  language: "zh-cn",
  dark_theme: true,
  sources: [],
};

function createMockHttp(
  handler: (url: string) => Response | Promise<Response>,
): HttpClientPool {
  return {
    request: (url: string) => Promise.resolve(handler(url)),
  } as unknown as HttpClientPool;
}

describe("updater manifest & ASAR verification", () => {
  it("rejects path traversal in manifest asar.file", () => {
    const raw = createFakeAsarBytes();
    const { manifest } = createValidManifest(raw);
    expect(() =>
      parseAppUpdateManifest({
        ...manifest,
        asar: { ...manifest.asar, file: "../evil.asar.gz" },
      }),
    ).toThrow();
  });

  it("verifies and decompresses a valid gzipped ASAR and rejects tampered bytes", async () => {
    const raw = createFakeAsarBytes();
    const { manifest, compressed } = createValidManifest(raw);

    const verified = await verifyAndDecompressAsar(compressed, manifest.asar);
    expect(verified.equals(raw)).toBe(true);

    const tampered = Buffer.from(compressed);
    tampered[tampered.length - 1] ^= 0xff;
    await expect(
      verifyAndDecompressAsar(tampered, manifest.asar),
    ).rejects.toThrow("SHA-512");

    const invalidAsar = Buffer.from("not-an-asar-payload-at-all");
    const invalidGz = gzipSync(invalidAsar);
    await expect(
      verifyAndDecompressAsar(invalidGz, {
        ...manifest.asar,
        size: invalidGz.length,
        sha512: sha512Base64(invalidGz),
        uncompressedSize: invalidAsar.length,
        uncompressedSha512: sha512Base64(invalidAsar),
      }),
    ).rejects.toThrow("malformed pickle header");
  });
});

describe("incremental capability & apply scripts", () => {
  it("detects dev mode, AppImage read-only, and writable packaged resources", async () => {
    const dir = await makeTempDir("freesteam-cap-");
    const appAsar = path.join(dir, "app.asar");
    await fs.writeFile(appAsar, createFakeAsarBytes());

    expect(
      await detectIncrementalCapability({
        isPackaged: false,
        platform: "win32",
        appPath: appAsar,
        appImagePath: null,
      }),
    ).toEqual({ canApply: false, reason: "dev_mode" });

    expect(
      await detectIncrementalCapability({
        isPackaged: true,
        platform: "linux",
        appPath: appAsar,
        appImagePath: "/home/user/Free-Steam.AppImage",
      }),
    ).toEqual({ canApply: false, reason: "appimage_readonly" });

    expect(
      await detectIncrementalCapability({
        isPackaged: true,
        platform: "win32",
        appPath: appAsar,
        appImagePath: null,
      }),
    ).toEqual({ canApply: true, reason: null });
  });

  it("generates Windows and POSIX apply scripts with backup and rollback", () => {
    const winScript = buildWindowsApplyScript({
      pid: 4321,
      targetAsar: "C:\\Users\\Me\\Free Steam\\resources\\app.asar",
      stagedAsar: "C:\\Temp\\app-1.1.0.stage",
      execPath: "C:\\Users\\Me\\Free Steam\\Free Steam.exe",
    });
    expect(winScript).toContain('tasklist /FI "PID eq 4321"');
    expect(winScript).toContain('move /Y "%TARGET%" "%BACKUP%"');
    expect(winScript).toContain('move /Y "%STAGED%" "%TARGET%"');
    expect(winScript).toContain('start "" "%EXEC%"');

    const macScript = buildPosixApplyScript({
      pid: 9876,
      targetAsar: "/Applications/Free Steam.app/Contents/Resources/app.asar",
      stagedAsar: "/tmp/app-1.1.0.stage",
      execPath: "/Applications/Free Steam.app/Contents/MacOS/Free Steam",
      isDarwin: true,
    });
    expect(macScript).toContain("PID=9876");
    expect(macScript).toContain("codesign --force --deep --sign -");
    expect(macScript).toContain("open -n '/Applications/Free Steam.app'");
  });
});

describe("AppUpdaterService", () => {
  it("completes full incremental check, download, verify, and apply flow", async () => {
    const dir = await makeTempDir("freesteam-upd-");
    const resourcesDir = path.join(dir, "resources");
    const cacheDir = path.join(dir, "cache");
    await fs.mkdir(resourcesDir, { recursive: true });
    const appAsar = path.join(resourcesDir, "app.asar");
    await fs.writeFile(appAsar, createFakeAsarBytes());

    const rawNew = createFakeAsarBytes();
    const { manifest, compressed } = createValidManifest(rawNew, {
      version: "1.2.0",
      electronVersion: "45.8.2",
    });

    const http = createMockHttp((url) => {
      if (url.endsWith("app-update.json")) {
        return new Response(JSON.stringify(manifest), { status: 200 });
      }
      if (url.endsWith(manifest.asar.file)) {
        return new Response(new Uint8Array(compressed), { status: 200 });
      }
      return new Response("not found", { status: 404 });
    });

    const states: AppUpdateState[] = [];
    let spawnedStagedPath: string | null = null;
    let quitCalled = false;

    const env: UpdateRuntimeEnv = {
      isPackaged: true,
      platform: "win32",
      appPath: appAsar,
      execPath: path.join(dir, "Free Steam.exe"),
      pid: 1234,
      appImagePath: null,
      electronVersion: "45.8.2",
      appVersion: "1.0.0",
    };

    const service = new AppUpdaterService({
      http,
      configRef: () => BASE_CONFIG,
      emitState: (state) => states.push(state),
      env,
      cacheDir,
      quitApp: () => {
        quitCalled = true;
      },
      spawnHelper: async ({ stagedAsarPath }) => {
        spawnedStagedPath = stagedAsarPath;
      },
    });

    const checked = await service.check();
    expect(checked.status).toBe("available");
    expect(checked.mode).toBe("incremental");
    expect(checked.latest_version).toBe("1.2.0");
    expect(checked.total_bytes).toBe(compressed.length);

    const downloaded = await service.download();
    expect(downloaded.status).toBe("downloaded");
    expect(downloaded.progress).toBe(100);

    await service.apply();
    expect(quitCalled).toBe(true);
    expect(spawnedStagedPath).toBeTruthy();
    if (spawnedStagedPath) {
      const written = await fs.readFile(spawnedStagedPath);
      expect(written.equals(rawNew)).toBe(true);
    }
    expect(states.some((s) => s.status === "downloading")).toBe(true);
  });

  it("falls back to full installer when Electron version changes", async () => {
    const dir = await makeTempDir("freesteam-mismatch-");
    const appAsar = path.join(dir, "app.asar");
    await fs.writeFile(appAsar, createFakeAsarBytes());

    const { manifest } = createValidManifest(createFakeAsarBytes(), {
      version: "2.0.0",
      electronVersion: "46.0.0",
    });

    const service = new AppUpdaterService({
      http: createMockHttp(
        () => new Response(JSON.stringify(manifest), { status: 200 }),
      ),
      configRef: () => BASE_CONFIG,
      emitState: () => {},
      env: {
        isPackaged: true,
        platform: "win32",
        appPath: appAsar,
        execPath: path.join(dir, "Free Steam.exe"),
        pid: 1234,
        appImagePath: null,
        electronVersion: "45.8.2",
        appVersion: "1.0.0",
      },
      cacheDir: path.join(dir, "cache"),
      quitApp: () => {},
    });

    const checked = await service.check();
    expect(checked.status).toBe("available");
    expect(checked.mode).toBe("full");
    expect(checked.fallback_reason).toBe("electron_mismatch");
  });

  it("falls back to GitHub Releases API when app-update.json is 404 and stays silent on startup errors", async () => {
    const dir = await makeTempDir("freesteam-fallback-");
    const appAsar = path.join(dir, "app.asar");
    await fs.writeFile(appAsar, createFakeAsarBytes());

    const http = createMockHttp((url) => {
      if (url.endsWith("app-update.json")) {
        return new Response("not found", { status: 404 });
      }
      if (url.includes("/releases/latest")) {
        return new Response(
          JSON.stringify({
            tag_name: "v1.3.0",
            html_url:
              "https://github.com/ChouChiu/free-steam/releases/tag/v1.3.0",
          }),
          { status: 200 },
        );
      }
      return new Response("not found", { status: 404 });
    });

    const service = new AppUpdaterService({
      http,
      configRef: () => BASE_CONFIG,
      emitState: () => {},
      env: {
        isPackaged: true,
        platform: "win32",
        appPath: appAsar,
        execPath: path.join(dir, "Free Steam.exe"),
        pid: 1234,
        appImagePath: null,
        electronVersion: "45.8.2",
        appVersion: "1.0.0",
      },
      cacheDir: path.join(dir, "cache"),
      quitApp: () => {},
    });

    const checked = await service.check();
    expect(checked.status).toBe("available");
    expect(checked.mode).toBe("full");
    expect(checked.fallback_reason).toBe("no_incremental_asset");

    const silentFailService = new AppUpdaterService({
      http: createMockHttp(() => Promise.reject(new Error("offline"))),
      configRef: () => BASE_CONFIG,
      emitState: () => {},
      env: {
        isPackaged: true,
        platform: "win32",
        appPath: appAsar,
        execPath: path.join(dir, "Free Steam.exe"),
        pid: 1234,
        appImagePath: null,
        electronVersion: "45.8.2",
        appVersion: "1.0.0",
      },
      cacheDir: path.join(dir, "cache"),
      quitApp: () => {},
    });

    const silentState = await silentFailService.check({ silent: true });
    expect(silentState.status).toBe("idle");
    expect(silentState.error).toBeNull();
  });
});
