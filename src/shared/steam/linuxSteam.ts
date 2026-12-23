import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import type { SteamEnvironment } from "@shared/types/index.ts";

const execFileAsync = promisify(execFile);

const POLL_INTERVAL_MS = 200;
const GRACEFUL_SHUTDOWN_TIMEOUT_MS = 6_000;
export const SIGTERM_WAIT_TIMEOUT_MS = 4_000;
const SIGKILL_WAIT_TIMEOUT_MS = 2_000;

const POLLUTED_ENV_KEYS = [
  "ELECTRON_RUN_AS_NODE",
  "ELECTRON_NO_ATTACH_CONSOLE",
  "NODE_OPTIONS",
  "CHROME_DESKTOP",
  "APPIMAGE",
  "APPDIR",
  "ARGV0",
  "OWD",
  "LD_AUDIT",
  "LD_PRELOAD",
];

export function buildCleanLaunchEnv(
  baseEnv: NodeJS.ProcessEnv = process.env,
): NodeJS.ProcessEnv {
  const clean: NodeJS.ProcessEnv = { ...baseEnv };
  for (const key of POLLUTED_ENV_KEYS) delete clean[key];
  if (clean.LD_LIBRARY_PATH?.includes("/tmp/.mount_")) {
    delete clean.LD_LIBRARY_PATH;
  }
  return clean;
}

function isExecutableFile(filePath: string): boolean {
  try {
    fs.accessSync(filePath, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function isManagedSteamShim(filePath: string): boolean {
  try {
    const fd = fs.openSync(filePath, "r");
    try {
      const buf = Buffer.alloc(256);
      const bytesRead = fs.readSync(fd, buf, 0, buf.length, 0);
      return buf
        .subarray(0, bytesRead)
        .toString("utf8")
        .includes("slsteam-moon");
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

export function resolveLinuxShutdownCommand(
  env: SteamEnvironment,
  homeDir = process.env.HOME || os.homedir() || "",
): { command: string; args: string[] } | null {
  if (env.is_flatpak) {
    return {
      command: "flatpak",
      args: ["run", "com.valvesoftware.Steam", "-shutdown"],
    };
  }

  const steamShCandidates = [
    env.root_dir ? path.join(env.root_dir, "steam.sh") : "",
    homeDir ? path.join(homeDir, ".local/share/Steam/steam.sh") : "",
    homeDir ? path.join(homeDir, ".steam/steam/steam.sh") : "",
    homeDir ? path.join(homeDir, ".steam/debian-installation/steam.sh") : "",
  ].filter(Boolean);

  for (const candidate of steamShCandidates) {
    if (isExecutableFile(candidate)) {
      return { command: candidate, args: ["-shutdown"] };
    }
  }

  for (const systemBin of [
    "/usr/games/steam",
    "/usr/bin/steam",
    "/usr/local/bin/steam",
  ]) {
    if (isExecutableFile(systemBin) && !isManagedSteamShim(systemBin)) {
      return { command: systemBin, args: ["-shutdown"] };
    }
  }

  return null;
}

export function resolveLinuxLaunchCommand(
  env: SteamEnvironment,
  homeDir = process.env.HOME || os.homedir() || "",
): { command: string; args: string[]; label: string; successMessage: string } {
  if (env.slssteam_wrapper && isExecutableFile(env.slssteam_wrapper)) {
    return {
      command: env.slssteam_wrapper,
      args: [],
      label: "wrapper",
      successMessage: `Launched via ${env.slssteam_wrapper}`,
    };
  }
  if (env.is_flatpak) {
    return {
      command: "flatpak",
      args: ["run", "com.valvesoftware.Steam"],
      label: "Flatpak Steam",
      successMessage: "Launched Flatpak Steam",
    };
  }
  const steamShCandidates = [
    env.root_dir ? path.join(env.root_dir, "steam.sh") : "",
    homeDir ? path.join(homeDir, ".local/share/Steam/steam.sh") : "",
  ].filter(Boolean);
  for (const candidate of steamShCandidates) {
    if (isExecutableFile(candidate)) {
      return {
        command: candidate,
        args: [],
        label: "Steam",
        successMessage: `Launched ${candidate}`,
      };
    }
  }
  return {
    command: "steam",
    args: [],
    label: "Steam",
    successMessage: "Launched Steam",
  };
}

function currentUidArg(): string[] {
  return typeof process.getuid === "function"
    ? ["-u", String(process.getuid())]
    : [];
}

export function isSteamPidFileAlive(
  homeDir = process.env.HOME || os.homedir() || "",
): boolean {
  if (!homeDir) return false;
  const pidFiles = [
    path.join(homeDir, ".steam/steam.pid"),
    path.join(homeDir, ".var/app/com.valvesoftware.Steam/.steam/steam.pid"),
  ];
  for (const pidFile of pidFiles) {
    try {
      const rawPid = fs.readFileSync(pidFile, "utf8").trim();
      if (!/^\d+$/.test(rawPid)) continue;
      const pid = Number(rawPid);
      if (pid <= 0) continue;
      process.kill(pid, 0);
      const comm = fs
        .readFileSync(`/proc/${pid}/comm`, "utf8")
        .trim()
        .toLowerCase();
      if (comm === "steam" || comm === "steam.sh") return true;
    } catch {
      // PID file missing or process already exited
    }
  }
  return false;
}

export async function hasLinuxProcess(processName: string): Promise<boolean> {
  try {
    await execFileAsync("pgrep", [...currentUidArg(), "-x", processName], {
      timeout: 2000,
    });
    return true;
  } catch {
    return false;
  }
}

export async function waitUntilStopped(
  isStillAlive: () => Promise<boolean>,
  timeoutMs: number,
  sleepFn: (ms: number) => Promise<void> = sleep,
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (await isStillAlive()) {
    if (Date.now() >= deadline) return false;
    await sleepFn(POLL_INTERVAL_MS);
  }
  return true;
}

export async function signalLinuxSteamProcesses(
  signal: "TERM" | "KILL",
): Promise<void> {
  const uidArgs = currentUidArg();
  for (const procName of ["steam", "steamwebhelper"]) {
    await execFileAsync("pkill", [`-${signal}`, ...uidArgs, "-x", procName], {
      timeout: 5000,
    }).catch(() => undefined);
  }
}

export interface LinuxRestartOps {
  isSteamAlive: () => Promise<boolean>;
  sendGracefulShutdown: (env: SteamEnvironment) => Promise<void>;
  signalProcesses: (signal: "TERM" | "KILL") => Promise<void>;
  launchSteam: (env: SteamEnvironment) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  gracefulTimeoutMs?: number;
  termTimeoutMs?: number;
  killTimeoutMs?: number;
}

export async function restartSteamLinuxWithOps(
  env: SteamEnvironment,
  ops: LinuxRestartOps,
): Promise<string> {
  if (await ops.isSteamAlive()) {
    await ops.sendGracefulShutdown(env);
    let stopped = await waitUntilStopped(
      ops.isSteamAlive,
      ops.gracefulTimeoutMs ?? GRACEFUL_SHUTDOWN_TIMEOUT_MS,
      ops.sleep,
    );
    if (!stopped) {
      await ops.signalProcesses("TERM");
      stopped = await waitUntilStopped(
        ops.isSteamAlive,
        ops.termTimeoutMs ?? SIGTERM_WAIT_TIMEOUT_MS,
        ops.sleep,
      );
    }
    if (!stopped) {
      await ops.signalProcesses("KILL");
      await waitUntilStopped(
        ops.isSteamAlive,
        ops.killTimeoutMs ?? SIGKILL_WAIT_TIMEOUT_MS,
        ops.sleep,
      );
    }
    await ops.sleep(300);
  }
  return ops.launchSteam(env);
}
