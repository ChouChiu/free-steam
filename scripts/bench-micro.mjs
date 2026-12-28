import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

export async function runMicroBenchmarks(ROOT, home) {
  const load = (file) => import(pathToFileURL(path.join(ROOT, file)).href);
  const { parseLua } = await load("src/shared/steam/luaScript.ts");
  const { readDepotKeys, mergeDepotKeys } = await load(
    "src/shared/steam/vdf.ts",
  );
  const { filterAndSortLibrary } = await load(
    "src/features/library/shared/libraryFilters.ts",
  );

  const sampleLua = Array.from(
    { length: 40 },
    (_, i) =>
      `addappid(${1091500 + i}, 1, "${"a".repeat(64)}")\nsetManifestid(${1091500 + i}, "12345678901234567${i}")`,
  ).join("\n");
  for (let i = 0; i < 50; i++) parseLua(sampleLua, 1091500);
  let t0 = performance.now();
  for (let i = 0; i < 1000; i++) parseLua(sampleLua, 1091500);
  const parseLua_1000x_ms = +(performance.now() - t0).toFixed(2);

  const vdfLines = [
    '"InstallConfigStore" { "Software" { "Valve" { "Steam" { "depots" {',
  ];
  for (let i = 0; i < 500; i++) {
    vdfLines.push(`  "${100000 + i}" { "DecryptionKey" "${"b".repeat(64)}" }`);
  }
  vdfLines.push("} } } } }");
  const sampleVdf = vdfLines.join("\n");
  const newKeys = new Map(
    Array.from({ length: 50 }, (_, i) => [200000 + i, "c".repeat(64)]),
  );
  for (let i = 0; i < 10; i++) {
    readDepotKeys(sampleVdf);
    mergeDepotKeys(sampleVdf, newKeys);
  }
  t0 = performance.now();
  for (let i = 0; i < 200; i++) {
    readDepotKeys(sampleVdf);
    mergeDepotKeys(sampleVdf, newKeys);
  }
  const vdfReadMerge_200x_ms = +(performance.now() - t0).toFixed(2);

  const lib = Array.from({ length: 5000 }, (_, i) => ({
    app_id: 1000 + i,
    name: `Game Title ${5000 - i} Edition`,
    header_url: "",
    short_description: "",
    release_date: "",
    source_id: "api-valvex-r2",
    installed_at: i,
    depot_count: 3,
    manifest_count: 3,
    installed_dlc_ids: i % 3 === 0 ? [i + 1] : [],
    known_dlcs: [],
  }));
  for (let i = 0; i < 10; i++) {
    filterAndSortLibrary(lib, {
      query: "Title 1",
      filterBy: "all",
      sortBy: "name",
    });
  }
  t0 = performance.now();
  for (let i = 0; i < 200; i++) {
    filterAndSortLibrary(lib, {
      query: "Title 1",
      filterBy: "all",
      sortBy: "name",
    });
  }
  const filterSort5000_200x_ms = +(performance.now() - t0).toFixed(2);

  const tmpDb = path.join(home, "micro.db");
  const entries = Array.from({ length: 50_000 }, (_, i) => [
    100000 + i,
    "d".repeat(64),
  ]);
  const lookupIds = Array.from({ length: 40 }, (_, i) => 100000 + i * 100);
  let sqliteWrite50k_ms = 0;
  let sqliteBatchRead40x500_ms = 0;

  const { SqliteConnection } = await load("src/shared/main/sqlite.ts");
  const { SourcesRepo } = await load("src/features/sources/main/repo.ts");
  let conn;
  try {
    conn = SqliteConnection.open(tmpDb);
    const repo = new SourcesRepo(conn);
    if (
      typeof repo.replaceDepotKeys !== "function" ||
      typeof repo.getDepotKeysBatch !== "function"
    )
      throw new Error("Unsupported depot-key repository interface");
    t0 = performance.now();
    repo.replaceDepotKeys("bench", entries, {
      etag: null,
      lastModified: null,
      updatedAt: 1,
    });
    sqliteWrite50k_ms = +(performance.now() - t0).toFixed(2);
    for (let i = 0; i < 10; i++) repo.getDepotKeysBatch("bench", lookupIds);
    t0 = performance.now();
    for (let i = 0; i < 500; i++) repo.getDepotKeysBatch("bench", lookupIds);
    sqliteBatchRead40x500_ms = +(performance.now() - t0).toFixed(2);
  } finally {
    conn?.close();
  }
  for (const suffix of ["", "-wal", "-shm"]) {
    fs.rmSync(`${tmpDb}${suffix}`, { force: true });
  }

  return {
    parseLua_1000x_ms,
    vdfReadMerge_200x_ms,
    filterSort5000_200x_ms,
    sqliteWrite50k_ms,
    sqliteBatchRead40x500_ms,
  };
}

if (process.argv.includes("--worker")) {
  try {
    const root = process.argv[process.argv.indexOf("--root") + 1];
    const home = process.argv[process.argv.indexOf("--home") + 1];
    const result = await runMicroBenchmarks(root, home);
    console.log(
      `[bench:micro] ${JSON.stringify({ metrics: result, versions: { ...process.versions } })}`,
    );
  } catch (error) {
    console.error(error?.stack ?? String(error));
    process.exitCode = 1;
  }
}
