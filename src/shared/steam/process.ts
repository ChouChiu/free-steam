import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { promisify } from "node:util";
import type { AppConfig, SteamEnvironment } from "@shared/types/index.ts";
import { AppError, formatError } from "../main/error.ts";

const execFileAsync = promisify(execFile);

function spawnDetached(
  command: string,
  args: string[] = [],
  cwd?: string,
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (errorMessage: string | null) => {
      if (!settled) {
        settled = true;
        resolve(errorMessage);
      }
    };
    try {
      const child = spawn(command, args, {
        cwd,
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      });
      child.once("error", (error) => finish(formatError(error)));
      child.once("spawn", () => {
        child.unref();
        finish(null);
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
  const errorMessage = await spawnDetached(command, args, cwd);
  if (errorMessage) {
    throw AppError.backend(`Failed to launch ${label}: ${errorMessage}`);
  }
  return successMessage;
}

export async function isSteamRunning(): Promise<boolean> {
  try {
    if (process.platform === "linux") {
      await execFileAsync("pgrep", ["-x", "steam"], { timeout: 2000 });
      return true;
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

export async function restartSteam(
  env: SteamEnvironment,
  config: Pick<AppConfig, "active_backend" | "greenluma_dir">,
): Promise<string> {
  if (process.platform === "linux") {
    await spawnDetached("steam", ["-shutdown"]);
    let running = true;
    for (let attempt = 0; attempt < 8 && running; attempt++) {
      running = await isSteamRunning();
      if (running) await sleep(200);
    }
    if (running) {
      for (const procName of ["steam", "steamwebhelper"]) {
        await execFileAsync("pkill", ["-x", procName], {
          timeout: 5000,
        }).catch(() => {});
      }
      await sleep(500);
    }
    if (env.slssteam_wrapper && fs.existsSync(env.slssteam_wrapper)) {
      return launchDetachedOrThrow(
        env.slssteam_wrapper,
        [],
        "wrapper",
        `Launched via ${env.slssteam_wrapper}`,
      );
    }
    if (env.is_flatpak) {
      return launchDetachedOrThrow(
        "flatpak",
        ["run", "com.valvesoftware.Steam"],
        "Flatpak Steam",
        "Launched Flatpak Steam",
      );
    }
    return launchDetachedOrThrow("steam", [], "Steam", "Launched Steam");
  }

  if (process.platform === "win32") {
    await execFileAsync("taskkill", ["/F", "/IM", "steam.exe"], {
      windowsHide: true,
      timeout: 5000,
    }).catch(() => {});
    await sleep(800);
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
