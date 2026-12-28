import fs from "node:fs";
import path from "node:path";
import {
  createProfile,
  isolatedEnv,
  observeChild,
  parseArgs,
  removeProfile,
  sleep,
  stopChild,
  summarize,
} from "./bench-helpers.mjs";
import { collectRuntime } from "./bench-runtime.mjs";
import {
  collectBundleMetrics,
  collectCodeMetrics,
  collectEnvironment,
} from "./bench-static.mjs";

export async function collectMicro(options) {
  const runs = [];
  for (let run = 1; run <= options.runs; run++) {
    const home = createProfile();
    const state = observeChild(
      process.versions.bun ? process.execPath : "bun",
      [
        path.join(import.meta.dirname, "bench-micro.mjs"),
        "--worker",
        "--root",
        options.root,
        "--home",
        home,
      ],
      { cwd: options.root, env: isolatedEnv(home) },
    );
    const deadline = performance.now() + 120000;
    while (!state.closed && performance.now() < deadline) await sleep(25);
    const timedOut = !state.closed;
    const cleanup = removeProfile(home, await stopChild(state));
    let payload = null;
    let parseError = null;
    try {
      const line = state.stdout
        .split("\n")
        .find((item) => item.startsWith("[bench:micro] "));
      if (line) payload = JSON.parse(line.slice("[bench:micro] ".length));
    } catch (error) {
      parseError = error.message;
    }
    const ok =
      !timedOut &&
      state.exit?.code === 0 &&
      payload?.metrics &&
      cleanup.confirmed;
    runs.push({
      run,
      status: ok ? "ok" : timedOut ? "timeout" : "failed",
      reason: ok
        ? null
        : (state.error ??
          parseError ??
          (cleanup.confirmed
            ? "Worker failed or returned no metrics"
            : cleanup.retainedProfileReason)),
      metrics: payload?.metrics ?? null,
      versions: payload?.versions ?? null,
      stdout: state.stdout,
      stderr: state.stderr,
      stdoutTruncated: state.stdoutTruncated,
      stderrTruncated: state.stderrTruncated,
      exit: state.exit,
      cleanup,
    });
  }
  const keys = [
    "parseLua_1000x_ms",
    "vdfReadMerge_200x_ms",
    "filterSort5000_200x_ms",
    "sqliteWrite50k_ms",
    "sqliteBatchRead40x500_ms",
  ];
  const summary = Object.fromEntries(
    keys.map((key) => [
      key,
      summarize(
        runs.map((run) => (run.status === "ok" ? run.metrics[key] : null)),
      ),
    ]),
  );
  return {
    ...Object.fromEntries(keys.map((key) => [key, summary[key].p50])),
    status: runs.every((run) => run.status === "ok") ? "ok" : "incomplete",
    runs,
    summary,
    comparisonStatistic: "p50",
    method:
      "Fresh external Bun worker and temporary HOME/XDG/SQLite per run; deterministic synthetic workloads; JS warmup before timings",
    databaseInterface: "split-repository",
  };
}

export async function runBenchmark(options) {
  const report = {
    schemaVersion: 2,
    timestamp: new Date().toISOString(),
    environment: collectEnvironment(options.root),
    options,
    code: collectCodeMetrics(options.root, options.checker),
    bundle: collectBundleMetrics(options.root),
    micro: await collectMicro(options),
    electronRuntime: options.withElectron
      ? await collectRuntime(options)
      : null,
  };
  report.status =
    report.micro.status === "ok" &&
    (!options.withElectron || report.electronRuntime.status === "ok")
      ? "ok"
      : "incomplete";
  return report;
}

const help = [
  "Usage: bun scripts/bench.mjs [options]",
  "  --runs N                  Independent micro runs and cold/warm Electron pairs (default 5)",
  "  --root PATH               Read source/build and launch app from this root (baseline supported)",
  "  --sample-duration MS      Post-startup periodic runtime sample window (default 3200)",
  "  --sample-interval MS      PID-tree sample cadence (default 250, minimum 25)",
  "  --startup-timeout MS      Startup marker deadline (default 15000)",
  "  --with-electron           Launch only installed local Electron; no download",
  "  --packaged                Launch release/staging/linux-unpacked/free-steam only; never fallback",
  "  --electron-bin PATH       Explicit installed executable (packaged requires --packaged)",
  "  --out PATH                Write JSON report (legacy scalar fields retain p50)",
  "  --checker PATH            Optional static checker (or FREESTEAM_BENCH_CHECKER)",
  "  --gpu-driver PATH         Read explicitly selected driver metric; otherwise GPU device busy N/A",
  "Cold profile is new temporary app data, not cold OS disk cache; warm profile reuses only the preceding cold profile.",
  "Packaged runtime uses the unpacked staging payload (not published); installer metrics use release/finalized only.",
  "Runtime DNS is blocked by Chromium host-resolver-rules; no OS network sandbox. No host Steam launch.",
  "CPU uses PID-tree utime/stime ticks, not GPU busy. Missing PSS/USS is null. Failed launches retain stderr/status.",
  "Profiles are removed only after confirmed child exit; failed cleanup retains the profile path.",
].join("\n");

if (import.meta.main) {
  try {
    const options = parseArgs(process.argv.slice(2));
    if (options.help) console.log(help);
    else {
      const report = await runBenchmark(options);
      const json = JSON.stringify(report, null, 2);
      if (options.out) {
        fs.mkdirSync(path.dirname(options.out), { recursive: true });
        fs.writeFileSync(options.out, `${json}\n`);
      }
      console.log(json);
      if (report.status !== "ok") process.exitCode = 1;
    }
  } catch (error) {
    console.error(error?.stack ?? String(error));
    process.exitCode = 1;
  }
}
