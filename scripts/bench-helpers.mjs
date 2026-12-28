import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_ROOT = path.resolve(import.meta.dirname, "..");
export const round = (value, digits = 2) =>
  Number.isFinite(value) ? +value.toFixed(digits) : null;
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export function parseArgs(args) {
  const options = {
    root: DEFAULT_ROOT,
    runs: 5,
    sampleDuration: 3200,
    sampleInterval: 250,
    startupTimeout: 15000,
    withElectron: false,
    packaged: false,
    electronBin: null,
    out: null,
    checker: process.env.FREESTEAM_BENCH_CHECKER || null,
    gpuDriver: null,
    help: false,
  };
  const values = {
    "--root": "root",
    "--runs": "runs",
    "--sample-duration": "sampleDuration",
    "--sample-interval": "sampleInterval",
    "--startup-timeout": "startupTimeout",
    "--out": "out",
    "--checker": "checker",
    "--gpu-driver": "gpuDriver",
    "--electron-bin": "electronBin",
  };
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === "--help" || arg === "-h") options.help = true;
    else if (arg === "--with-electron") options.withElectron = true;
    else if (arg === "--packaged") {
      options.packaged = true;
      options.withElectron = true;
    } else if (values[arg]) {
      const value = args[++i];
      if (!value || value.startsWith("--"))
        throw new Error(`Missing value for ${arg}`);
      const key = values[arg];
      options[key] = [
        "runs",
        "sampleDuration",
        "sampleInterval",
        "startupTimeout",
      ].includes(key)
        ? Number(value)
        : value;
    } else throw new Error(`Unknown option: ${arg}`);
  }
  for (const key of [
    "runs",
    "sampleDuration",
    "sampleInterval",
    "startupTimeout",
  ]) {
    if (!Number.isSafeInteger(options[key]) || options[key] < 1)
      throw new Error(
        `${key} must be a positive integer (durations in milliseconds)`,
      );
  }
  if (
    options.runs > 100 ||
    options.sampleDuration > 120000 ||
    options.startupTimeout > 120000 ||
    options.sampleInterval < 25
  )
    throw new Error(
      "Limits: runs <= 100; durations <= 120000ms; sample interval >= 25ms",
    );
  options.root = fs.realpathSync(path.resolve(options.root));
  for (const key of ["out", "checker", "gpuDriver", "electronBin"])
    if (options[key]) options[key] = path.resolve(options[key]);
  if (options.electronBin) options.withElectron = true;
  return options;
}

export function quantile(values, q) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return null;
  const index = (sorted.length - 1) * q;
  const low = Math.floor(index);
  return round(
    sorted[low] + (sorted[Math.ceil(index)] - sorted[low]) * (index - low),
  );
}

export function summarize(values) {
  const valid = values.filter(Number.isFinite);
  return {
    count: valid.length,
    missing: values.length - valid.length,
    min: valid.length ? round(Math.min(...valid)) : null,
    p50: quantile(valid, 0.5),
    p95: quantile(valid, 0.95),
    max: valid.length ? round(Math.max(...valid)) : null,
  };
}

export function walkFiles(dir, predicate = () => true) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const entry of fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkFiles(full, predicate));
    else if (entry.isFile() && predicate(full, entry.name)) out.push(full);
  }
  return out;
}

export const fileBytes = (file) =>
  fs.existsSync(file) ? fs.statSync(file).size : null;
export const dirBytes = (dir) =>
  fs.existsSync(dir)
    ? walkFiles(dir).reduce((sum, file) => sum + fs.statSync(file).size, 0)
    : null;

export function createProfile() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), "freesteam-bench-"));
  for (const dir of ["config", "data", "cache", "tmp"])
    fs.mkdirSync(path.join(home, dir));
  return home;
}

export function isolatedEnv(home, base = process.env) {
  const env = {
    ...base,
    HOME: home,
    USERPROFILE: home,
    APPDATA: path.join(home, "config"),
    LOCALAPPDATA: path.join(home, "data"),
    XDG_CONFIG_HOME: path.join(home, "config"),
    XDG_DATA_HOME: path.join(home, "data"),
    XDG_CACHE_HOME: path.join(home, "cache"),
    TMPDIR: path.join(home, "tmp"),
    FREESTEAM_BENCH_STARTUP: "1",
    FREESTEAM_BENCH_OFFLINE: "1",
  };
  for (const key of [
    "ELECTRON_RUN_AS_NODE",
    "NODE_OPTIONS",
    "NODE_PATH",
    "ELECTRON_RENDERER_URL",
    "STEAM_COMPAT_DATA_PATH",
    "STEAM_COMPAT_CLIENT_INSTALL_PATH",
  ])
    delete env[key];
  return env;
}

export function parseStat(text) {
  const end = text.lastIndexOf(")");
  if (end < 0) return null;
  const fields = text
    .slice(end + 2)
    .trim()
    .split(/\s+/);
  const ticks = Number(fields[11]) + Number(fields[12]);
  const startTime = fields[19];
  return fields.length >= 22 && Number.isFinite(ticks)
    ? { state: fields[0], ticks, startTime }
    : null;
}

export function readStat(pid, procRoot = "/proc") {
  try {
    return parseStat(
      fs.readFileSync(path.join(procRoot, String(pid), "stat"), "utf8"),
    );
  } catch {
    return null;
  }
}

export function ownedPids(rootPid, procRoot = "/proc") {
  const found = new Set();
  const pending = [rootPid];
  while (pending.length) {
    const pid = pending.pop();
    if (!Number.isSafeInteger(pid) || pid <= 0 || found.has(pid)) continue;
    if (!readStat(pid, procRoot)) continue;
    found.add(pid);
    try {
      const taskRoot = path.join(procRoot, String(pid), "task");
      for (const tid of fs.readdirSync(taskRoot)) {
        if (!/^\d+$/.test(tid)) continue;
        try {
          const children = fs
            .readFileSync(path.join(taskRoot, tid, "children"), "utf8")
            .trim();
          if (children) pending.push(...children.split(/\s+/).map(Number));
        } catch {}
      }
    } catch {}
  }
  return [...found];
}

export function observeChild(command, args, options) {
  const started = performance.now();
  const child = spawn(command, args, {
    ...options,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"],
  });
  const state = {
    child,
    started,
    stdout: "",
    stderr: "",
    stdoutTruncated: false,
    stderrTruncated: false,
    error: null,
    exit: null,
    closed: false,
    onStdout: null,
  };
  const append = (key, chunk) => {
    const text = chunk.toString("utf8");
    state[key] += text;
    if (state[key].length > 65536) {
      state[key] = state[key].slice(-65536);
      state[`${key}Truncated`] = true;
    }
    if (key === "stdout") state.onStdout?.(text);
  };
  child.stdout?.on("data", (chunk) => append("stdout", chunk));
  child.stderr?.on("data", (chunk) => append("stderr", chunk));
  child.on("error", (error) => {
    state.error = error.message;
  });
  state.exitPromise = new Promise((resolve) => {
    child.once("exit", (code, signal) => {
      state.exit = {
        code,
        signal,
        elapsedMs: round(performance.now() - started),
      };
    });
    child.once("close", (code, signal) => {
      state.exit ??= {
        code,
        signal,
        elapsedMs: round(performance.now() - started),
      };
      state.closed = true;
      resolve(state.exit);
    });
  });
  return state;
}

export async function stopChild(state, identities = new Map(), graceMs = 1500) {
  const pid = state.child.pid;
  if (pid)
    for (const ownedPid of ownedPids(pid)) {
      const stat = readStat(ownedPid);
      if (stat) identities.set(ownedPid, stat.startTime);
    }
  const signal = (name) => {
    if (pid && !state.closed) {
      try {
        if (process.platform === "win32") state.child.kill(name);
        else process.kill(-pid, name);
      } catch {}
    }
    for (const [ownedPid, startTime] of identities) {
      const stat = readStat(ownedPid);
      if (stat?.startTime === startTime && stat.state !== "Z") {
        try {
          process.kill(ownedPid, name);
        } catch {}
      }
    }
  };
  const alive = () =>
    [...identities].some(([ownedPid, startTime]) => {
      const stat = readStat(ownedPid);
      return stat?.startTime === startTime && stat.state !== "Z";
    });
  if (!state.exit) {
    try {
      state.child.kill("SIGTERM");
    } catch {}
  }
  let deadline = performance.now() + graceMs;
  while (!state.exit && !state.closed && performance.now() < deadline)
    await sleep(25);
  if (!state.closed || alive()) signal("SIGTERM");
  deadline = performance.now() + graceMs;
  while ((!state.closed || alive()) && performance.now() < deadline)
    await sleep(25);
  if (!state.closed || alive()) signal("SIGKILL");
  deadline = performance.now() + 3000;
  while ((!state.closed || alive()) && performance.now() < deadline)
    await sleep(25);
  const confirmed = state.closed && !alive();
  if (confirmed) await state.exitPromise;
  return {
    confirmed,
    exit: state.exit,
    retainedProfileReason: confirmed
      ? null
      : "Process exit not confirmed; profile retained",
  };
}

export function removeProfile(home, cleanup) {
  if (cleanup.confirmed) fs.rmSync(home, { recursive: true, force: true });
  return {
    ...cleanup,
    profileRemoved: cleanup.confirmed,
    retainedProfile: cleanup.confirmed ? null : home,
  };
}

export function clockTicks() {
  try {
    const value = Number(
      execFileSync("getconf", ["CLK_TCK"], { encoding: "utf8", timeout: 2000 }),
    );
    return value > 0 ? value : null;
  } catch {
    return null;
  }
}
