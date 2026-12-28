import fs from "node:fs";
import path from "node:path";
import {
  clockTicks,
  createProfile,
  isolatedEnv,
  observeChild,
  ownedPids,
  readStat,
  removeProfile,
  round,
  sleep,
  stopChild,
  summarize,
} from "./bench-helpers.mjs";

const kb = (text, key) => {
  const match = text?.match(new RegExp(`^${key}:\\s*(\\d+)`, "m"));
  return match ? Number(match[1]) : null;
};
const mb = (value) => (value === null ? null : round(value / 1024));
const total = (processes, key) =>
  processes.length && processes.every((item) => item[key] !== null)
    ? round(processes.reduce((sum, item) => sum + item[key], 0))
    : null;
const read = (file) => {
  try {
    return fs.readFileSync(file, "utf8");
  } catch {
    return null;
  }
};

export function sampleTree(
  rootPid,
  previous = null,
  ticksPerSecond = null,
  procRoot = "/proc",
) {
  const sampledAt = performance.now();
  const processes = [];
  for (const pid of ownedPids(rootPid, procRoot)) {
    const dir = path.join(procRoot, String(pid));
    const stat = readStat(pid, procRoot);
    if (!stat) continue;
    const status = read(path.join(dir, "status"));
    const rollup = read(path.join(dir, "smaps_rollup"));
    const cmd = read(path.join(dir, "cmdline"));
    const type =
      cmd?.match(/--type=([^\s\0]+)/)?.[1] ??
      (pid === rootPid ? "main" : "child");
    const old = previous?.processes.find(
      (item) => item.pid === pid && item.startTime === stat.startTime,
    );
    const cpuMs =
      ticksPerSecond && old
        ? round(
            (Math.max(0, stat.ticks - old.cpuTicks) * 1000) / ticksPerSecond,
          )
        : null;
    const clean = kb(rollup, "Private_Clean");
    const dirty = kb(rollup, "Private_Dirty");
    const huge = kb(rollup, "Private_Hugetlb") ?? 0;
    const uss = clean === null || dirty === null ? null : clean + dirty + huge;
    const drm = [];
    const fdRoot = path.join(dir, "fdinfo");
    try {
      for (const fd of fs.readdirSync(fdRoot)) {
        const text = read(path.join(fdRoot, fd));
        if (!text?.includes("drm-driver:")) continue;
        const identity = text.match(/^drm-client-id:\s*(.+)$/m)?.[1] ?? fd;
        if (drm.some((item) => item.clientId === identity)) continue;
        drm.push({
          clientId: identity,
          driver: text.match(/^drm-driver:\s*(.+)$/m)?.[1] ?? null,
          engines: [...text.matchAll(/^drm-engine-([^:]+):\s*(\d+) ns$/gm)].map(
            (m) => ({ engine: m[1], busyNs: m[2] }),
          ),
        });
      }
    } catch {}
    processes.push({
      pid,
      type,
      startTime: stat.startTime,
      cpuTicks: stat.ticks,
      cpuMs,
      rssMb: mb(kb(status, "VmRSS")),
      pssMb: mb(kb(rollup, "Pss")),
      ussMb: mb(uss),
      privateDirtyMb: mb(dirty),
      drm,
    });
  }
  const elapsed = previous ? sampledAt - previous.sampledAt : null;
  const disappeared = previous?.processes.some(
    (item) =>
      !processes.some(
        (current) =>
          current.pid === item.pid && current.startTime === item.startTime,
      ),
  );
  const cpuMs = disappeared ? null : total(processes, "cpuMs");
  return {
    sampledAt,
    elapsedMs: round(elapsed),
    processCount: processes.length,
    mainRssMb: processes.find((item) => item.pid === rootPid)?.rssMb ?? null,
    totalRssMb: total(processes, "rssMb"),
    totalPssMb: total(processes, "pssMb"),
    totalUssMb: total(processes, "ussMb"),
    totalPrivateDirtyMb: total(processes, "privateDirtyMb"),
    cpuMs,
    cpuPercent:
      elapsed > 0 && cpuMs !== null ? round((cpuMs * 100) / elapsed) : null,
    processes,
  };
}

export function startupParser(onRecord) {
  let buffer = "";
  let errors = 0;
  return {
    push(chunk) {
      buffer += chunk;
      const lines = buffer.split("\n");
      buffer = lines.pop();
      if (buffer.length > 65536) {
        buffer = buffer.slice(-65536);
        errors++;
      }
      for (const line of lines) {
        const marker = line.indexOf("[bench:startup]");
        if (marker < 0) continue;
        try {
          const record = JSON.parse(
            line.slice(marker + "[bench:startup]".length).trim(),
          );
          if (!record || typeof record !== "object" || Array.isArray(record))
            throw new Error("Invalid startup record");
          onRecord(record);
        } catch {
          errors++;
        }
      }
    },
    get errors() {
      return errors;
    },
  };
}

export function resolveElectron(options) {
  const packaged = path.join(
    options.root,
    "release/staging/linux-unpacked/free-steam",
  );
  const bin =
    options.electronBin ??
    (options.packaged
      ? packaged
      : [
          path.join(options.root, "node_modules/electron/dist/electron"),
          path.join(options.root, "node_modules/.bin/electron"),
        ].find(fs.existsSync));
  if (!bin || !fs.existsSync(bin))
    return {
      status: "unavailable",
      reason: options.packaged
        ? "Packaged binary missing; no development fallback"
        : "Local Electron binary missing",
      executable: bin ?? null,
    };
  return {
    status: "available",
    executable: fs.realpathSync(bin),
    args: [
      ...(options.packaged ? [] : [options.root]),
      "--host-resolver-rules=MAP * ~NOTFOUND",
    ],
  };
}

export async function probeRuntime(
  options,
  profile,
  profileState,
  run,
  target = resolveElectron(options),
) {
  if (target.status !== "available")
    return {
      ...target,
      profileState,
      run,
      startup: null,
      externalSpawnToStartupMs: null,
    };
  const state = observeChild(target.executable, target.args, {
    cwd: options.root,
    env: isolatedEnv(profile),
  });
  let startup = null;
  let externalSpawnToStartupMs = null;
  const startupStages = [];
  const parser = startupParser((record) => {
    const elapsedMs = round(performance.now() - state.started);
    startupStages.push({ record, externalSpawnMs: elapsedMs });
    if (
      !startup &&
      (typeof record.showReason === "string" ||
        Number.isFinite(record.windowShownMs) ||
        Number.isFinite(record.readyToShowMs))
    ) {
      startup = record;
      externalSpawnToStartupMs = elapsedMs;
    }
  });
  state.onStdout = (chunk) => parser.push(chunk);
  const samples = [];
  const identities = new Map();
  const ticksPerSecond = clockTicks();
  let status = "ok";
  let reason = null;
  let cleanup;
  const sample = () => {
    if (!state.child.pid || process.platform !== "linux") return;
    const value = sampleTree(state.child.pid, samples.at(-1), ticksPerSecond);
    value.elapsedFromSpawnMs = round(performance.now() - state.started);
    for (const item of value.processes)
      identities.set(item.pid, item.startTime);
    samples.push(value);
  };
  try {
    while (
      !startup &&
      !state.closed &&
      performance.now() - state.started < options.startupTimeout
    ) {
      sample();
      await sleep(options.sampleInterval);
    }
    if (!startup) {
      status = state.closed ? "failed" : "timeout";
      reason =
        state.error ??
        (state.closed
          ? "Child exited before startup marker"
          : "Startup marker timeout");
    }
    if (startup) {
      const until = performance.now() + options.sampleDuration;
      while (!state.closed && performance.now() < until) {
        sample();
        await sleep(
          Math.min(
            options.sampleInterval,
            Math.max(1, until - performance.now()),
          ),
        );
      }
      if (state.closed) {
        status = "failed";
        reason = "Child exited during sample window";
      }
    }
  } catch (error) {
    status = "failed";
    reason = error.message;
  } finally {
    sample();
    cleanup = await stopChild(state, identities);
  }
  if (!cleanup.confirmed) {
    status = "cleanup-failed";
    reason = cleanup.retainedProfileReason;
  }
  if (
    state.exit?.signal &&
    !["SIGTERM", "SIGKILL"].includes(state.exit.signal)
  ) {
    status = "failed";
    reason = `Child terminated with unexpected signal ${state.exit.signal}`;
  } else if (
    state.exit?.code !== null &&
    state.exit?.code !== undefined &&
    state.exit.code !== 0
  ) {
    status = "failed";
    reason = state.error ?? `Child exited with error code ${state.exit.code}`;
  }
  const last = samples.filter((item) => item.processCount > 0).at(-1);
  return {
    run,
    profileState,
    status,
    reason,
    executable: target.executable,
    args: target.args,
    offline:
      "Chromium DNS blocked via host-resolver-rules; not an OS network sandbox",
    startup,
    startupStages,
    externalSpawnToStartupMs,
    startupParseErrors: parser.errors,
    processCount: last?.processCount ?? null,
    mainRssMb: last?.mainRssMb ?? null,
    totalRssMb: last?.totalRssMb ?? null,
    totalPssMb: last?.totalPssMb ?? null,
    totalUssMb: last?.totalUssMb ?? null,
    totalPrivateDirtyMb: last?.totalPrivateDirtyMb ?? null,
    processes: last?.processes ?? [],
    samples,
    sampleSummary: Object.fromEntries(
      ["totalRssMb", "totalPssMb", "totalUssMb", "cpuPercent"].map((key) => [
        key,
        summarize(samples.map((item) => item[key])),
      ]),
    ),
    sampleSummaryScope: "Entire launch including startup; CPU is not idle CPU",
    steadyWindow: {
      startAfterStartupMs: 1000,
      definition:
        "Post-startup samples with complete CPU intervals starting at least 1000ms after startup marker; no UI work was requested, not an idle guarantee",
      summary: Object.fromEntries(
        ["totalRssMb", "totalPssMb", "totalUssMb", "cpuPercent"].map((key) => [
          key,
          summarize(
            samples
              .filter(
                (item) =>
                  externalSpawnToStartupMs !== null &&
                  item.elapsedFromSpawnMs - (item.elapsedMs ?? 0) >=
                    externalSpawnToStartupMs + 1000,
              )
              .map((item) => item[key]),
          ),
        ]),
      ),
    },
    cpuMethod: {
      ticksPerSecond,
      definition:
        "utime + stime deltas for same PID/starttime; 100% = one logical core; new/disappeared PID intervals are incomplete",
    },
    gpu: {
      status: samples.some((item) =>
        item.processes.some((proc) =>
          proc.drm.some((drm) => drm.engines.length),
        ),
      )
        ? "passive-counters"
        : "N/A",
      method:
        "Owned PID-tree DRM fdinfo cumulative per-engine nanoseconds, not GPU-process CPU or device GPU utilization",
      deviceBusyPercent: null,
    },
    stdout: state.stdout,
    stderr: state.stderr,
    stdoutTruncated: state.stdoutTruncated,
    stderrTruncated: state.stderrTruncated,
    exit: state.exit,
    cleanup,
  };
}

export async function collectRuntime(options) {
  const target = resolveElectron(options);
  if (target.status !== "available")
    return {
      ...target,
      startup: null,
      profiles: {},
      gpu: { status: "N/A", reason: "No runtime launched" },
    };
  const results = { "cold-profile": [], "warm-profile": [] };
  for (let run = 1; run <= options.runs; run++) {
    const home = createProfile();
    const cold = await probeRuntime(options, home, "cold-profile", run, target);
    results["cold-profile"].push(cold);
    if (cold.status === "ok" && cold.cleanup.confirmed)
      results["warm-profile"].push(
        await probeRuntime(options, home, "warm-profile", run, target),
      );
    else
      results["warm-profile"].push({
        run,
        profileState: "warm-profile",
        status: "skipped",
        reason: "Cold profile launch failed",
        startup: null,
        externalSpawnToStartupMs: null,
      });
    const cleanup = results["warm-profile"].at(-1).cleanup ?? cold.cleanup;
    const removed = removeProfile(home, cleanup);
    cold.profileCleanup = removed;
    results["warm-profile"].at(-1).profileCleanup = removed;
  }
  const profiles = Object.fromEntries(
    Object.entries(results).map(([key, runs]) => [
      key,
      {
        runs,
        summary: Object.fromEntries(
          [
            "externalSpawnToStartupMs",
            "totalRssMb",
            "totalPssMb",
            "totalUssMb",
          ].map((metric) => [
            metric,
            summarize(
              runs.map((run) => (run.status === "ok" ? run[metric] : null)),
            ),
          ]),
        ),
      },
    ]),
  );
  const coldRuns = results["cold-profile"].filter((run) => run.status === "ok");
  const median = (key) => summarize(coldRuns.map((run) => run[key])).p50;
  return {
    status: Object.values(results).every((runs) =>
      runs.every((run) => run.status === "ok"),
    )
      ? "ok"
      : "incomplete",
    profiles,
    comparisonProfile: "cold-profile",
    processCount: median("processCount"),
    mainRssMb: median("mainRssMb"),
    totalRssMb: median("totalRssMb"),
    totalPssMb: median("totalPssMb"),
    totalUssMb: median("totalUssMb"),
    totalPrivateDirtyMb: median("totalPrivateDirtyMb"),
    startup: coldRuns[0]?.startup ?? null,
    externalSpawnToStartupMs: median("externalSpawnToStartupMs"),
    processes: coldRuns[0]?.processes ?? [],
    notes: [
      "Cold profile means new app profile, not cold OS page cache",
      "Warm profile follows one successful cold launch on the same temporary profile",
      "Internal startup clocks are version-specific; compare externalSpawnToStartupMs instead",
      "Missing process metrics are null; summed RSS double-counts shared pages",
    ],
    gpuDriver: options.gpuDriver
      ? {
          path: options.gpuDriver,
          value: read(options.gpuDriver)?.trim() ?? null,
          status: read(options.gpuDriver) === null ? "N/A" : "read",
          scope:
            "Explicit caller-selected driver value; device-global, not app attribution",
        }
      : { status: "N/A", reason: "No explicit driver metric path selected" },
  };
}
