import { expect, test } from "bun:test";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { unzipAsync, zipAsync } from "@shared/main/archive.ts";
import { createSteamEnvironment } from "@shared/steam/detect.ts";
import {
  batchExportGameZips,
  exportGameZip,
  inspectLocalPackage,
  parseLocalPackage,
} from "./packageFiles.ts";

test("inspects Lua, archives, and direct manifests with their existing ID hints", async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "fs-packages-"));
  try {
    const lua = path.join(dir, "42.LUA");
    const zip = path.join(dir, "42_backup.ZIP");
    const manifest = path.join(dir, "10_900.manifest");
    const key = "a".repeat(64);
    const body = Buffer.from(
      [`addappid(10,1,"${key}")`, 'setManifestid(10,"900")'].join("\n"),
    );
    await fsp.writeFile(lua, body);
    await fsp.writeFile(zip, await zipAsync({ "10.lua": body }));
    await fsp.writeFile(manifest, "manifest-content");
    expect(await inspectLocalPackage(lua)).toMatchObject({
      app_id: 42,
      file_kind: "lua",
      manifest_count: 1,
      has_decryption_keys: true,
    });
    expect(await parseLocalPackage(zip)).toMatchObject({
      app_id: 42,
      source_id: "local-zip",
    });
    expect(await parseLocalPackage(manifest)).toMatchObject({
      app_id: 10,
      source_id: "local-manifest",
      depots: [{ depot_id: 10, manifest_id: "900" }],
    });
    await expect(
      parseLocalPackage(path.join(dir, "10.manifest")),
    ).rejects.toThrow("Invalid manifest filename format");
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});

test("prefers the root depot cache, falls back to the config cache, and reports partial export results in order", async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "fs-packages-"));
  const env = createSteamEnvironment(dir, false);
  try {
    await Promise.all(
      [env.stplugin_dir, env.depotcache_dir, env.config_depotcache_dir].map(
        (folder) => fsp.mkdir(folder, { recursive: true }),
      ),
    );
    const lua = [
      "addappid(42)",
      'setManifestid(10,"910")',
      'setManifestid(11,"911")',
      'setManifestid(12,"912")',
    ].join("\n");
    await fsp.writeFile(path.join(env.stplugin_dir, "42.lua"), lua);
    await fsp.writeFile(
      path.join(env.depotcache_dir, "10_910.manifest"),
      "primary",
    );
    await fsp.writeFile(
      path.join(env.config_depotcache_dir, "10_910.manifest"),
      "secondary",
    );
    await fsp.writeFile(
      path.join(env.config_depotcache_dir, "11_911.manifest"),
      "fallback",
    );
    const archive = path.join(dir, "direct.zip");
    expect(await exportGameZip(env, 42, archive)).toBe(3);
    const entries = await unzipAsync(await fsp.readFile(archive));
    expect(Object.keys(entries).sort()).toEqual([
      "42.lua",
      "depotcache/10_910.manifest",
      "depotcache/11_911.manifest",
    ]);
    expect(Buffer.from(entries["depotcache/10_910.manifest"]).toString()).toBe(
      "primary",
    );
    expect(Buffer.from(entries["depotcache/11_911.manifest"]).toString()).toBe(
      "fallback",
    );

    const target = path.join(dir, "batch");
    await fsp.mkdir(path.join(target, "43.zip"), { recursive: true });
    const results = await batchExportGameZips([43, 42, 44], target, () => env);
    expect(
      results.map((row) => [row.app_id, row.ok, row.files_written]),
    ).toEqual([
      [43, false, 0],
      [42, true, 3],
      [44, true, 0],
    ]);
    expect(results[0]?.error).toBeTruthy();
    expect(results[1]?.error).toBeNull();
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
});
