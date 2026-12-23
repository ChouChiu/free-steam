import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.resolve(import.meta.dirname, "..");

function walkFiles(dir, predicate) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, predicate));
    else if (predicate(full, entry.name)) out.push(full);
  }
  return out;
}

function dirBytes(dir) {
  return walkFiles(dir, () => true).reduce(
    (sum, file) => sum + fs.statSync(file).size,
    0,
  );
}

function fileBytes(file) {
  return fs.existsSync(file) ? fs.statSync(file).size : null;
}

function collectCodeMetrics() {
  const srcRoot = path.join(ROOT, "src");
  const files = walkFiles(
    srcRoot,
    (_full, name) =>
      /\.(ts|tsx|css)$/.test(name) &&
      !name.endsWith(".test.ts") &&
      !name.endsWith(".d.ts"),
  );
  const lineCounts = files.map((file) => ({
    file: path.relative(ROOT, file),
    lines: fs.readFileSync(file, "utf8").split("\n").length,
  }));
  const totalLines = lineCounts.reduce((a, b) => a + b.lines, 0);
  const over300 = lineCounts
    .filter((x) => x.lines > 300)
    .sort((a, b) => b.lines - a.lines);

  let crossFeatureImports = 0;
  let emptyCatches = 0;
  let asUnknownCasts = 0;
  for (const { file } of lineCounts) {
    const content = fs.readFileSync(path.join(ROOT, file), "utf8");
    const feat = file.match(/^src\/features\/([^/]+)\//)?.[1];
    if (feat) {
      for (const m of content.matchAll(/from\s+["']@features\/([^/"']+)/g)) {
        if (m[1] !== feat) crossFeatureImports++;
      }
    }
    emptyCatches += (content.match(/catch\s*(\([^)]*\))?\s*\{\s*\}/g) || [])
      .length;
    asUnknownCasts += (content.match(/as\s+unknown\s+as/g) || []).length;
  }

  let mantineErrors = null;
  let mantineWarnings = null;
  const checker = "/home/chouchiu/.agents/skills/mantine-ui/scripts/check.mjs";
  if (fs.existsSync(checker)) {
    let out = "";
    try {
      out = execFileSync("node", [checker, "src"], {
        cwd: ROOT,
        encoding: "utf8",
      });
    } catch (err) {
      out = `${err.stdout ?? ""}${err.stderr ?? ""}`;
    }
    const m = out.match(
      /mantine-ui check:\s*(\d+)\s*error\(s\),\s*(\d+)\s*warning\(s\)/,
    );
    if (m) {
      mantineErrors = Number(m[1]);
      mantineWarnings = Number(m[2]);
    }
  }

  const pkg = JSON.parse(
    fs.readFileSync(path.join(ROOT, "package.json"), "utf8"),
  );
  const depCount =
    Object.keys(pkg.dependencies ?? {}).length +
    Object.keys(pkg.devDependencies ?? {}).length;

  return {
    prodFiles: files.length,
    totalProdLines: totalLines,
    avgLinesPerFile: +(totalLines / files.length).toFixed(1),
    maxFileLines: Math.max(...lineCounts.map((x) => x.lines)),
    filesOver300Lines: over300.length,
    globalCssLines: fs.existsSync(
      path.join(ROOT, "src/app/renderer/global.css"),
    )
      ? fs
          .readFileSync(path.join(ROOT, "src/app/renderer/global.css"), "utf8")
          .split("\n").length
      : 0,
    cssModuleCount: files.filter((f) => f.endsWith(".module.css")).length,
    crossFeatureImports,
    emptyCatches,
    asUnknownCasts,
    mantineErrors,
    mantineWarnings,
    depCount,
  };
}

function collectBundleMetrics() {
  const releaseDir = path.join(ROOT, "release");
  const releaseFiles = fs.existsSync(releaseDir)
    ? fs.readdirSync(releaseDir)
    : [];
  const standaloneDeb = releaseFiles.find(
    (f) => f.endsWith(".deb") && !f.includes("-lite"),
  );
  const liteDeb = releaseFiles.find(
    (f) => f.endsWith(".deb") && f.includes("-lite"),
  );
  const appImage = releaseFiles.find((f) => f.endsWith(".AppImage"));
  const asarPath = path.join(releaseDir, "linux-unpacked/resources/app.asar");
  const unpackedDir = path.join(releaseDir, "linux-unpacked");

  return {
    outMainBytes: dirBytes(path.join(ROOT, "out/main")),
    outPreloadBytes: dirBytes(path.join(ROOT, "out/preload")),
    outRendererBytes: dirBytes(path.join(ROOT, "out/renderer")),
    appAsarBytes: fileBytes(asarPath),
    linuxUnpackedBytes: fs.existsSync(unpackedDir)
      ? dirBytes(unpackedDir)
      : null,
    standaloneDebBytes: standaloneDeb
      ? fileBytes(path.join(releaseDir, standaloneDeb))
      : null,
    appImageBytes: appImage ? fileBytes(path.join(releaseDir, appImage)) : null,
    liteDebBytes: liteDeb ? fileBytes(path.join(releaseDir, liteDeb)) : null,
  };
}

async function runMicroBenchmarks() {
  const { parseLua } = await import("../src/shared/steam/luaScript.ts");
  const { readDepotKeys, mergeDepotKeys } = await import(
    "../src/shared/steam/vdf.ts"
  );
  const { filterAndSortLibrary } = await import(
    "../src/features/library/shared/libraryFilters.ts"
  );

  // Warmup + measure parseLua
  const sampleLua = Array.from(
    { length: 40 },
    (_, i) =>
      `addappid(${1091500 + i}, 1, "${"a".repeat(64)}")\nsetManifestid(${1091500 + i}, "12345678901234567${i}")`,
  ).join("\n");
  for (let i = 0; i < 50; i++) parseLua(sampleLua, 1091500);
  let t0 = performance.now();
  for (let i = 0; i < 1000; i++) parseLua(sampleLua, 1091500);
  const parseLua_1000x_ms = +(performance.now() - t0).toFixed(2);

  // Warmup + measure VDF read + merge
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

  // Warmup + measure filterAndSortLibrary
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

  // SQLite depot_keys write + batch lookup (works for both legacy db.ts and split sqlite.ts + SourcesRepo)
  const tmpDb = path.join(os.tmpdir(), `fs-bench-${Date.now()}.db`);
  const entries = Array.from({ length: 50_000 }, (_, i) => [
    100000 + i,
    "d".repeat(64),
  ]);
  const lookupIds = Array.from({ length: 40 }, (_, i) => 100000 + i * 100);
  let sqliteWrite50k_ms = 0;
  let sqliteBatchRead40x500_ms = 0;

  if (fs.existsSync(path.join(ROOT, "src/shared/main/sqlite.ts"))) {
    const { SqliteConnection } = await import("../src/shared/main/sqlite.ts");
    const { SourcesRepo } = await import(
      "../src/features/sources/main/repo.ts"
    );
    const conn = SqliteConnection.open(tmpDb);
    const repo = new SourcesRepo(conn);
    t0 = performance.now();
    repo.replaceDepotKeys("bench", entries, {
      etag: null,
      lastModified: null,
      updatedAt: Date.now(),
    });
    sqliteWrite50k_ms = +(performance.now() - t0).toFixed(2);
    t0 = performance.now();
    for (let i = 0; i < 500; i++) repo.getDepotKeysBatch("bench", lookupIds);
    sqliteBatchRead40x500_ms = +(performance.now() - t0).toFixed(2);
    conn.close();
  } else {
    const { AppDatabase } = await import("../src/shared/main/db.ts");
    const db = AppDatabase.open(tmpDb);
    t0 = performance.now();
    db.replaceDepotKeys("bench", entries, {
      etag: null,
      lastModified: null,
      updatedAt: Date.now(),
    });
    sqliteWrite50k_ms = +(performance.now() - t0).toFixed(2);
    t0 = performance.now();
    for (let i = 0; i < 500; i++) db.getDepotKeysBatch("bench", lookupIds);
    sqliteBatchRead40x500_ms = +(performance.now() - t0).toFixed(2);
    db.close();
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

function readProcessTreeMemory(rootPid) {
  const procEntries = fs.readdirSync("/proc").filter((n) => /^\d+$/.test(n));
  const childrenByParent = new Map();
  const infoByPid = new Map();
  for (const pidStr of procEntries) {
    try {
      const status = fs.readFileSync(`/proc/${pidStr}/status`, "utf8");
      const ppid = Number(status.match(/^PPid:\s*(\d+)/m)?.[1] ?? 0);
      const rss = Number(status.match(/^VmRSS:\s*(\d+)/m)?.[1] ?? 0);
      let pss = 0;
      let privDirty = 0;
      try {
        const rollup = fs.readFileSync(`/proc/${pidStr}/smaps_rollup`, "utf8");
        pss = Number(rollup.match(/^Pss:\s*(\d+)/m)?.[1] ?? 0);
        privDirty = Number(rollup.match(/^Private_Dirty:\s*(\d+)/m)?.[1] ?? 0);
      } catch {}
      const cmd = fs
        .readFileSync(`/proc/${pidStr}/cmdline`, "utf8")
        .replace(/\0/g, " ")
        .trim();
      const typeMatch = cmd.match(/--type=([^\s]+)/);
      const utilMatch = cmd.match(/--utility-sub-type=([^\s]+)/);
      const label = utilMatch
        ? `util:${utilMatch[1].split(".").pop()}`
        : (typeMatch?.[1] ?? (cmd.includes("gdbus") ? "gdbus" : "main"));
      const pid = Number(pidStr);
      infoByPid.set(pid, { label, rss, pss, privDirty });
      if (!childrenByParent.has(ppid)) childrenByParent.set(ppid, []);
      childrenByParent.get(ppid).push(pid);
    } catch {}
  }
  const visited = new Set();
  const stack = [rootPid];
  let totalRssKb = 0;
  let totalPssKb = 0;
  let totalPrivDirtyKb = 0;
  const mainRssKb = infoByPid.get(rootPid)?.rss ?? 0;
  const processes = [];
  while (stack.length) {
    const pid = stack.pop();
    if (visited.has(pid)) continue;
    visited.add(pid);
    const entry = infoByPid.get(pid);
    if (entry) {
      totalRssKb += entry.rss;
      totalPssKb += entry.pss;
      totalPrivDirtyKb += entry.privDirty;
      processes.push({
        type: entry.label,
        rssMb: +(entry.rss / 1024).toFixed(1),
        pssMb: +(entry.pss / 1024).toFixed(1),
        privateDirtyMb: +(entry.privDirty / 1024).toFixed(1),
      });
    }
    for (const child of childrenByParent.get(pid) ?? []) stack.push(child);
  }
  return {
    processCount: processes.length,
    mainRssMb: +(mainRssKb / 1024).toFixed(1),
    totalRssMb: +(totalRssKb / 1024).toFixed(1),
    totalPssMb: +(totalPssKb / 1024).toFixed(1),
    totalPrivateDirtyMb: +(totalPrivDirtyKb / 1024).toFixed(1),
    processes,
  };
}

async function probeElectronRuntime(usePackaged) {
  const packagedBin = path.join(ROOT, "release/linux-unpacked/free-steam");
  const directBin = path.join(ROOT, "node_modules/electron/dist/electron");
  const electronBin =
    usePackaged && fs.existsSync(packagedBin)
      ? packagedBin
      : fs.existsSync(directBin)
        ? directBin
        : path.join(ROOT, "node_modules/.bin/electron");
  if (!fs.existsSync(electronBin)) return null;
  const launchArgs = electronBin === packagedBin ? [] : [ROOT];
  const tmpHome = fs.mkdtempSync(path.join(os.tmpdir(), "fs-electron-bench-"));
  let startup = null;
  const child = spawn(electronBin, launchArgs, {
    env: {
      ...process.env,
      HOME: tmpHome,
      XDG_CONFIG_HOME: path.join(tmpHome, ".config"),
      XDG_DATA_HOME: path.join(tmpHome, ".local/share"),
      XDG_CACHE_HOME: path.join(tmpHome, ".cache"),
      ELECTRON_DISABLE_SECURITY_WARNINGS: "1",
      FREESTEAM_BENCH_STARTUP: "1",
    },
    stdio: ["ignore", "pipe", "ignore"],
  });
  let stdoutBuf = "";
  child.stdout?.on("data", (chunk) => {
    stdoutBuf += chunk.toString("utf8");
    const match = stdoutBuf.match(/\[bench:startup\]\s*(\{[^\n]+\})/);
    if (match) {
      try {
        startup = JSON.parse(match[1]);
      } catch {
        // ignore malformed line
      }
    }
  });
  await new Promise((r) => setTimeout(r, 3200));
  const mem = readProcessTreeMemory(child.pid);
  try {
    child.kill("SIGTERM");
  } catch {}
  await new Promise((r) => setTimeout(r, 600));
  try {
    child.kill("SIGKILL");
  } catch {}
  fs.rmSync(tmpHome, { recursive: true, force: true });
  return { ...mem, startup };
}

const withElectron = process.argv.includes("--with-electron");
const usePackaged = process.argv.includes("--packaged");
const outArgIdx = process.argv.indexOf("--out");
const outPath = outArgIdx !== -1 ? process.argv[outArgIdx + 1] : null;

const report = {
  timestamp: new Date().toISOString(),
  code: collectCodeMetrics(),
  bundle: collectBundleMetrics(),
  micro: await runMicroBenchmarks(),
  electronRuntime: withElectron
    ? await probeElectronRuntime(usePackaged)
    : null,
};

const json = JSON.stringify(report, null, 2);
if (outPath) {
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, json);
}
console.log(json);
