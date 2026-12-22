import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import type { AppConfig, SteamEnvironment } from "@shared/types/index.ts";
import { AppError, formatError } from "../main/error.ts";
import {
  buildCleanLaunchEnv,
  hasLinuxProcess,
  isSteamPidFileAlive,
  type LinuxRestartOps,
  resolveLinuxLaunchCommand,
  resolveLinuxShutdownCommand,
  restartSteamLinuxWithOps,
  SIGTERM_WAIT_TIMEOUT_MS,
  signalLinuxSteamProcesses,
  waitUntilStopped,
} from "./linuxSteam.ts";

export {
  buildCleanLaunchEnv,
  type LinuxRestartOps,
  resolveLinuxLaunchCommand,
  resolveLinuxShutdownCommand,
  restartSteamLinuxWithOps,
};

const execFileAsync = promisify(execFile);
const IMMEDIATE_CRASH_WINDOW_MS = 250;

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
  } catch {
    return false;
  }
  return false;
}

async function isAnySteamProcessAliveLinux(): Promise<boolean> {
  return (await isSteamRunning()) || hasLinuxProcess("steamwebhelper");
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
      }).catch(() => undefined);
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
