import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import type { AppConfig, SteamEnvironment } from "@shared/types/index.ts";
import { AppError, formatError } from "../main/error.ts";

const execFileAsync = promisify(execFile);

const POLL_INTERVAL_MS = 200;
const GRACEFUL_SHUTDOWN_TIMEOUT_MS = 6_000;
const SIGTERM_WAIT_TIMEOUT_MS = 4_000;
const SIGKILL_WAIT_TIMEOUT_MS = 2_000;
const IMMEDIATE_CRASH_WINDOW_MS = 250;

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
  for (const key of POLLUTED_ENV_KEYS) {
    delete clean[key];
  }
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

  // Prefer the vanilla steam.sh inside the Steam directory so -shutdown never
  // runs through slsteam-moon wrapper/shims (which would arm crash-guard / Lumen).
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

function spawnDetached(
  command: string,
  args: string[] = [],
  options: {
    cwd?: string;
    env?: NodeJS.ProcessEnv;
    verifyStartup?: boolean;
  } = {},
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    let startupTimer: ReturnType<typeof setTimeout> | null = null;

    const finish = (errorMessage: string | null) => {
      if (settled) return;
      settled = true;
      if (startupTimer) {
        clearTimeout(startupTimer);
        startupTimer = null;
      }
      resolve(errorMessage);
    };

    try {
      const child = spawn(command, args, {
        cwd: options.cwd,
        env: options.env ?? buildCleanLaunchEnv(),
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      });

      child.once("error", (error) => finish(formatError(error)));

      if (options.verifyStartup) {
        child.once("exit", (code, signal) => {
          if (code !== null && code !== 0) {
            finish(`Process exited immediately with code ${code}`);
          } else if (signal) {
            finish(`Process terminated immediately by signal ${signal}`);
          } else {
            finish(null);
          }
        });
      }

      child.once("spawn", () => {
        if (!options.verifyStartup) {
          child.unref();
          finish(null);
          return;
        }
        startupTimer = setTimeout(() => {
          child.unref();
          finish(null);
        }, IMMEDIATE_CRASH_WINDOW_MS);
        startupTimer.unref?.();
      });
    } catch (error) {
      finish(formatError(error));
    }
  });
}

async function launchDetachedOrThrow(
  command: string,
  args: string[],
  label: string,
  successMessage: string,
  cwd?: string,
): Promise<string> {
  const errorMessage = await spawnDetached(command, args, {
    cwd,
    env: buildCleanLaunchEnv(),
    verifyStartup: true,
  });
  if (errorMessage) {
    throw AppError.backend(`Failed to launch ${label}: ${errorMessage}`);
  }
  return successMessage;
}

function currentUidArg(): string[] {
  return typeof process.getuid === "function"
    ? ["-u", String(process.getuid())]
    : [];
}

function isSteamPidFileAlive(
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
    } catch {}
  }
  return false;
}

async function hasLinuxProcess(processName: string): Promise<boolean> {
  try {
    await execFileAsync("pgrep", [...currentUidArg(), "-x", processName], {
      timeout: 2000,
    });
    return true;
  } catch {
    return false;
  }
}

export async function isSteamRunning(): Promise<boolean> {
  try {
    if (process.platform === "linux") {
      if (isSteamPidFileAlive()) return true;
      return await hasLinuxProcess("steam");
    }
    if (process.platform === "win32") {
      const { stdout } = await execFileAsync(
        "tasklist",
        ["/FI", "IMAGENAME eq steam.exe"],
        { encoding: "utf8", windowsHide: true, timeout: 3000 },
      );
      return stdout.toLowerCase().includes("steam.exe");
    }
  } catch {}
  return false;
}

async function isAnySteamProcessAliveLinux(): Promise<boolean> {
  if (await isSteamRunning()) return true;
  return hasLinuxProcess("steamwebhelper");
}

async function waitUntilStopped(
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

async function signalLinuxSteamProcesses(
  signal: "TERM" | "KILL",
): Promise<void> {
  const uidArgs = currentUidArg();
  for (const procName of ["steam", "steamwebhelper"]) {
    await execFileAsync("pkill", [`-${signal}`, ...uidArgs, "-x", procName], {
      timeout: 5000,
    }).catch(() => {});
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
  const currentlyRunning = await ops.isSteamAlive();

  if (currentlyRunning) {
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

    // Brief settle window for kernel socket / steam.pipe cleanup after exit.
    await ops.sleep(300);
  }

  return ops.launchSteam(env);
}

export async function restartSteam(
  env: SteamEnvironment,
  config: Pick<AppConfig, "active_backend" | "greenluma_dir">,
): Promise<string> {
  if (process.platform === "linux") {
    const homeDir = process.env.HOME || os.homedir() || undefined;
    return restartSteamLinuxWithOps(env, {
      isSteamAlive: isAnySteamProcessAliveLinux,
      sendGracefulShutdown: async (steamEnv) => {
        const shutdownCmd = resolveLinuxShutdownCommand(steamEnv, homeDir);
        if (shutdownCmd) {
          await spawnDetached(shutdownCmd.command, shutdownCmd.args, {
            cwd: homeDir,
            env: buildCleanLaunchEnv(),
          });
        }
      },
      signalProcesses: signalLinuxSteamProcesses,
      launchSteam: (steamEnv) => {
        const launch = resolveLinuxLaunchCommand(steamEnv, homeDir);
        return launchDetachedOrThrow(
          launch.command,
          launch.args,
          launch.label,
          launch.successMessage,
          homeDir,
        );
      },
      sleep,
    });
  }

  if (process.platform === "win32") {
    if (await isSteamRunning()) {
      await execFileAsync("taskkill", ["/F", "/IM", "steam.exe"], {
        windowsHide: true,
        timeout: 5000,
      }).catch(() => {});
      await waitUntilStopped(isSteamRunning, SIGTERM_WAIT_TIMEOUT_MS);
      await sleep(300);
    }
    if (config.active_backend === "greenluma" && config.greenluma_dir) {
      const injectorPath = path.join(config.greenluma_dir, "DLLInjector.exe");
      if (fs.existsSync(injectorPath)) {
        return launchDetachedOrThrow(
          injectorPath,
          [],
          "DLLInjector",
          `Launched GreenLuma (${injectorPath})`,
          config.greenluma_dir,
        );
      }
    }
    const steamExePath = path.join(env.root_dir, "steam.exe");
    return launchDetachedOrThrow(
      steamExePath,
      [],
      "steam.exe",
      `Launched ${steamExePath}`,
    );
  }

  throw AppError.backend("Unsupported platform");
}
