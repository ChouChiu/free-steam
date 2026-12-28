import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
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
  signalLinuxSteamProcesses,
} from "./linuxSteam.ts";
import {
  forceKillWindowsSteamProcesses,
  hasWindowsProcess,
  parseWindowsTasklistHasImage,
  resolveWindowsLaunchCommand,
  restartSteamWindowsWithOps,
  type WindowsRestartOps,
} from "./windowsSteam.ts";

export {
  buildCleanLaunchEnv,
  type LinuxRestartOps,
  parseWindowsTasklistHasImage,
  resolveLinuxLaunchCommand,
  resolveLinuxShutdownCommand,
  resolveWindowsLaunchCommand,
  restartSteamLinuxWithOps,
  restartSteamWindowsWithOps,
  type WindowsRestartOps,
};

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
      return await hasWindowsProcess("steam.exe");
    }
  } catch {
    return false;
  }
  return false;
}

async function isAnySteamProcessAliveLinux(): Promise<boolean> {
  return (await isSteamRunning()) || hasLinuxProcess("steamwebhelper");
}

async function isAnySteamProcessAliveWindows(): Promise<boolean> {
  return (
    (await hasWindowsProcess("steam.exe")) ||
    hasWindowsProcess("steamwebhelper.exe")
  );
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
    return restartSteamWindowsWithOps(env, config, {
      isSteamAlive: isAnySteamProcessAliveWindows,
      sendGracefulShutdown: async (steamEnv) => {
        const steamExePath = path.join(steamEnv.root_dir, "steam.exe");
        if (steamEnv.root_dir && fs.existsSync(steamExePath)) {
          await spawnDetached(steamExePath, ["-shutdown"], {
            cwd: steamEnv.root_dir,
            env: buildCleanLaunchEnv(),
          });
        }
      },
      forceKillProcesses: forceKillWindowsSteamProcesses,
      launchSteam: (steamEnv, cfg) => {
        const launch = resolveWindowsLaunchCommand(steamEnv, cfg);
        return launchDetachedOrThrow(
          launch.command,
          launch.args,
          launch.label,
          launch.successMessage,
          launch.cwd,
        );
      },
      sleep,
    });
  }

  throw AppError.backend("Unsupported platform");
}
