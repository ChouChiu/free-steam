import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createSteamEnvironment } from "@shared/steam/detect.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { clearLuaScanCache, listLuaGamesInDir } from "./helpers.ts";
import {
  LuaPluginAdapter,
  ManualExportAdapter,
  MillenniumAdapter,
  SlsSteamMoonAdapter,
} from "./luaBackends.ts";
import { BackendRegistry } from "./registry.ts";
import { type InstallPayload, isPlatformSupportedOn } from "./types.ts";
import {
  GREENLUMA_MAX_APPIDS,
  GreenLumaAdapter,
  SlsSteamAdapter,
  writeGreenLumaAppList,
} from "./vdfBackends.ts";
import { isNewerVersion } from "./versionCheck.ts";

const SAMPLE_KEY_A =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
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
    ...overrides,
  };
}

function samplePayload(appId: number): InstallPayload {
  return {
    app_id: appId,
    depots: [
      {
        depot_id: appId + 1,
        manifest_id: "9876543210123456789",
        decryption_key: SAMPLE_KEY_A,
        manifest_filename: `${appId + 1}_9876543210123456789.manifest`,
        manifest_bytes: new TextEncoder().encode("MANIFEST_BYTES"),
      },
    ],
    dlc_ids: [appId + 10, appId + 11],
    tokens: [],
  };
}

function withTempDir(fn: (dir: string) => Promise<void> | void) {
  return async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-backend-"));
    try {
      await fn(dir);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  };
}

describe("backends (6 core adapters)", () => {
  test(
    "slsteam_moon and lumen sync round-trip",
    withTempDir(async (dir) => {
      const env = createSteamEnvironment(path.join(dir, "Steam"), false);
      fs.mkdirSync(env.root_dir, { recursive: true });
      const lumenDir = path.join(dir, "Lumen");
      fs.mkdirSync(path.join(lumenDir, "lua"), { recursive: true });
      env.lumen_dir = lumenDir;
      const cfg = testConfig();

      expect(
        (await SlsSteamMoonAdapter.install(env, cfg, samplePayload(440)))
          .files_written,
      ).toBe(2);
      expect(fs.existsSync(path.join(env.stplugin_dir, "440.lua"))).toBe(true);
      expect(fs.existsSync(path.join(lumenDir, "lua/440.lua"))).toBe(true);
      expect(
        (await SlsSteamMoonAdapter.listInstalled(env, cfg))[0].dlc_ids,
      ).toEqual([450, 451]);
      await SlsSteamMoonAdapter.updateDlcs(env, cfg, 440, [450]);
      expect(
        (await SlsSteamMoonAdapter.listInstalled(env, cfg))[0].dlc_ids,
      ).toEqual([450]);
      await SlsSteamMoonAdapter.uninstall(env, cfg, 440);
      expect(fs.existsSync(path.join(env.stplugin_dir, "440.lua"))).toBe(false);
    }),
  );

  test(
    "slssteam yaml preserves unknown keys",
    withTempDir(async (dir) => {
      const env = createSteamEnvironment(path.join(dir, "Steam"), false);
      fs.mkdirSync(env.root_dir, { recursive: true });
      const yamlPath = path.join(dir, "config.yaml");
      fs.writeFileSync(
        yamlPath,
        "PlayNotOwnedGames: true\nAdditionalApps:\n  - 100\n",
        "utf8",
      );
      env.slssteam_config_path = yamlPath;
      const cfg = testConfig();

      const adapter = SlsSteamAdapter;
      await adapter.install(env, cfg, samplePayload(570));
      expect(fs.readFileSync(yamlPath, "utf8")).toContain(
        "PlayNotOwnedGames: true",
      );
      const ids = (await adapter.listInstalled(env, cfg)).map((g) => g.app_id);
      expect(ids).toContain(100);
      expect(ids).toContain(570);
      expect(ids).toContain(580);
      await adapter.uninstall(env, cfg, 570);
      expect(
        (await adapter.listInstalled(env, cfg)).some((g) => g.app_id === 570),
      ).toBe(false);
    }),
  );

  test(
    "lua_plugin, millennium, and manual_export round-trip",
    withTempDir(async (dir) => {
      const env = createSteamEnvironment(path.join(dir, "Steam"), false);
      fs.mkdirSync(env.root_dir, { recursive: true });
      const cfg = testConfig({ export_dir: path.join(dir, "exports") });

      await LuaPluginAdapter.install(env, cfg, samplePayload(220));
      expect(await LuaPluginAdapter.listInstalled(env, cfg)).toHaveLength(1);

      const pluginsDir = path.join(env.root_dir, "ext/plugins");
      fs.mkdirSync(path.join(pluginsDir, "luatools/lua"), { recursive: true });
      env.millennium_plugins_dir = pluginsDir;
      expect(MillenniumAdapter.detect(env, cfg).ready).toBe(true);
      await MillenniumAdapter.install(env, cfg, samplePayload(400));
      await MillenniumAdapter.updateDlcs(env, cfg, 400, [410]);
      expect(
        (await MillenniumAdapter.listInstalled(env, cfg)).find(
          (g) => g.app_id === 400,
        )?.dlc_ids,
      ).toEqual([410]);
      await MillenniumAdapter.uninstall(env, cfg, 400);

      const me = ManualExportAdapter;
      await me.install(env, cfg, samplePayload(620));
      expect(await me.listInstalled(env, cfg)).toHaveLength(1);
    }),
  );

  test(
    "greenluma enforces cap and reindexes",
    withTempDir(async (dir) => {
      const env = createSteamEnvironment(path.join(dir, "Steam"), false);
      fs.mkdirSync(env.root_dir, { recursive: true });
      const cfg = testConfig({ greenluma_dir: path.join(dir, "GreenLuma") });

      const gl = GreenLumaAdapter;
      await gl.install(env, cfg, samplePayload(10));
      const applist = path.join(dir, "GreenLuma/AppList");
      expect(fs.existsSync(path.join(applist, "2.txt"))).toBe(true);
      await gl.uninstall(env, cfg, 10);
      expect(fs.existsSync(path.join(applist, "2.txt"))).toBe(false);

      const tooMany = new Set<number>(
        Array.from({ length: GREENLUMA_MAX_APPIDS + 1 }, (_, i) => i + 1),
      );
      await expect(writeGreenLumaAppList(applist, tooMany)).rejects.toThrow();
    }),
  );

  test("registry filters by platform and exposes only 6 core backends", () => {
    expect(isPlatformSupportedOn("linux", "linux")).toBe(true);
    expect(isPlatformSupportedOn("linux", "win32")).toBe(false);
    expect(isPlatformSupportedOn("windows", "win32")).toBe(true);
    expect(isPlatformSupportedOn("cross_platform", "darwin")).toBe(true);

    const env = createSteamEnvironment("/nonexistent-steam-dir-xyz", false);
    const registry = new BackendRegistry();
    const statuses = registry.detectAll(env, testConfig());
    expect(statuses.some((s) => s.id === "manual_export")).toBe(true);
    expect(registry.supportedIds().length).toBe(statuses.length);
  });

  test(
    "listLuaGamesInDir caches unchanged files and invalidates on edit or delete",
    withTempDir(async (dir) => {
      clearLuaScanCache();
      const luaDir = path.join(dir, "stplug-in");
      fs.mkdirSync(luaDir, { recursive: true });
      const f1 = path.join(luaDir, "100.lua");
      const f2 = path.join(luaDir, "200.lua");
      fs.writeFileSync(f1, "addappid(100)\naddappid(101)\n", "utf8");
      fs.writeFileSync(f2, "addappid(200)\n", "utf8");
      // Non-numeric lua file should be ignored
      fs.writeFileSync(
        path.join(luaDir, "notes.lua"),
        "addappid(999)\n",
        "utf8",
      );

      const first = await listLuaGamesInDir(luaDir);
      expect(first.map((g) => g.app_id)).toEqual([100, 200]);
      expect(first[0].dlc_ids).toEqual([101]);

      // Modify f1 with new size and future mtime to ensure invalidation
      fs.writeFileSync(
        f1,
        "addappid(100)\naddappid(101)\naddappid(102)\n",
        "utf8",
      );
      const future = new Date(Date.now() + 2000);
      fs.utimesSync(f1, future, future);

      const second = await listLuaGamesInDir(luaDir);
      expect(second[0].dlc_ids).toEqual([101, 102]);

      // Delete f2 and verify removal
      fs.unlinkSync(f2);
      const third = await listLuaGamesInDir(luaDir);
      expect(third.map((g) => g.app_id)).toEqual([100]);

      clearLuaScanCache();
    }),
  );

  test("native semver comparator compares releases, prereleases, and coerced versions", () => {
    expect(isNewerVersion("v1.2.3", "v1.2.4")).toBe(true);
    expect(isNewerVersion("v1.2.4", "v1.2.3")).toBe(false);
    expect(isNewerVersion("1.2.0-beta.1", "1.2.0-beta.2")).toBe(true);
    expect(isNewerVersion("1.2.0-rc.1", "1.2.0")).toBe(true);
    expect(isNewerVersion("1.2.0", "1.2.0-rc.1")).toBe(false);
    expect(isNewerVersion("v1.2", "v1.3.0")).toBe(true);
    expect(isNewerVersion("local (2026-01-01)", "v1.0.0")).toBe(true);
    expect(isNewerVersion("abc1234", "def5678")).toBe(true);
    expect(isNewerVersion("abc1234", "abc1234")).toBe(false);
  });
});
