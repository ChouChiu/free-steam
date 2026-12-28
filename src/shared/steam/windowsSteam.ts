import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { AppConfig, SteamEnvironment } from "@shared/types/index.ts";
import { AppError } from "../main/error.ts";
import { waitUntilStopped } from "./linuxSteam.ts";

const execFileAsync = promisify(execFile);

const GRACEFUL_SHUTDOWN_TIMEOUT_MS = 6_000;
const FORCE_KILL_WAIT_TIMEOUT_MS = 4_000;

export function parseWindowsTasklistHasImage(
  stdout: string,
  imageName: string,
): boolean {
  const target = imageName.toLowerCase();
  for (const rawLine of stdout.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    const match = line.match(/^"([^"]+)"/);
    const name = (match ? match[1] : line.split(/\s+/)[0])?.toLowerCase();
    if (name === target) return true;
  }
  return false;
}

export async function hasWindowsProcess(imageName: string): Promise<boolean> {
  try {
    const { stdout } = await execFileAsync(
      "tasklist",
      ["/NH", "/FO", "CSV", "/FI", `IMAGENAME eq ${imageName}`],
      { encoding: "utf8", windowsHide: true, timeout: 3000 },
    );
    return parseWindowsTasklistHasImage(stdout, imageName);
  } catch {
    return false;
  }
}

export async function forceKillWindowsSteamProcesses(): Promise<void> {
  await execFileAsync("taskkill", ["/F", "/T", "/IM", "steam.exe"], {
    windowsHide: true,
    timeout: 5000,
  }).catch(() => undefined);
  await execFileAsync("taskkill", ["/F", "/IM", "steamwebhelper.exe"], {
    windowsHide: true,
    timeout: 5000,
  }).catch(() => undefined);
}

export function resolveWindowsLaunchCommand(
  env: SteamEnvironment,
  config: Pick<AppConfig, "active_backend" | "greenluma_dir">,
): {
  command: string;
  args: string[];
  cwd?: string;
  label: string;
  successMessage: string;
} {
  if (config.active_backend === "greenluma" && config.greenluma_dir) {
    const injectorPath = path.join(config.greenluma_dir, "DLLInjector.exe");
    if (fs.existsSync(injectorPath)) {
      return {
        command: injectorPath,
        args: [],
        cwd: config.greenluma_dir,
        label: "DLLInjector",
        successMessage: `Launched GreenLuma (${injectorPath})`,
      };
    }
  }
  const steamExePath = path.join(env.root_dir, "steam.exe");
  if (!env.root_dir || !fs.existsSync(steamExePath)) {
    throw AppError.backend(`Steam executable not found: ${steamExePath}`);
  }
  return {
    command: steamExePath,
    args: [],
    cwd: env.root_dir,
    label: "steam.exe",
    successMessage: `Launched ${steamExePath}`,
  };
}

export interface WindowsRestartOps {
  isSteamAlive: () => Promise<boolean>;
  sendGracefulShutdown: (env: SteamEnvironment) => Promise<void>;
  forceKillProcesses: () => Promise<void>;
  launchSteam: (
    env: SteamEnvironment,
    config: Pick<AppConfig, "active_backend" | "greenluma_dir">,
  ) => Promise<string>;
  sleep: (ms: number) => Promise<void>;
  gracefulTimeoutMs?: number;
  forceKillTimeoutMs?: number;
}

export async function restartSteamWindowsWithOps(
  env: SteamEnvironment,
  config: Pick<AppConfig, "active_backend" | "greenluma_dir">,
  ops: WindowsRestartOps,
): Promise<string> {
  if (await ops.isSteamAlive()) {
    await ops.sendGracefulShutdown(env);
    const stopped = await waitUntilStopped(
      ops.isSteamAlive,
      ops.gracefulTimeoutMs ?? GRACEFUL_SHUTDOWN_TIMEOUT_MS,
      ops.sleep,
    );
    if (!stopped) {
      await ops.forceKillProcesses();
      await waitUntilStopped(
        ops.isSteamAlive,
        ops.forceKillTimeoutMs ?? FORCE_KILL_WAIT_TIMEOUT_MS,
        ops.sleep,
      );
    }
    await ops.sleep(300);
  }
  return ops.launchSteam(env, config);
}
