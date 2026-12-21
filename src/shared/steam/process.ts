import { execFile, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import type { AppConfig, SteamEnvironment } from "@shared/types/index.ts";
import { AppError, formatError } from "../main/error.ts";

const execFileAsync = promisify(execFile);

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function spawnDetached(
  command: string,
  args: string[] = [],
  cwd?: string,
): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (errMsg: string | null) => {
      if (settled) return;
      settled = true;
      resolve(errMsg);
    };
    try {
      const child = spawn(command, args, {
        cwd,
        detached: true,
        stdio: "ignore",
        windowsHide: false,
      });
      child.once("error", (err) => finish(formatError(err)));
      child.once("spawn", () => {
        child.unref();
        finish(null);
      });
    } catch (err) {
      finish(formatError(err));
    }
  });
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
  } catch {
    return false;
  }
  return false;
}

export async function restartSteam(
  env: SteamEnvironment,
  cfg: Pick<AppConfig, "active_backend" | "greenluma_dir">,
): Promise<string> {
  if (process.platform === "linux") {
    await spawnDetached("steam", ["-shutdown"]);

    let running = true;
    for (let i = 0; i < 8; i++) {
      running = await isSteamRunning();
      if (!running) break;
      await sleepMs(200);
    }

    if (running) {
      await execFileAsync("pkill", ["-x", "steam"], { timeout: 5000 }).catch(
        () => {},
      );
      await execFileAsync("pkill", ["-x", "steamwebhelper"], {
        timeout: 5000,
      }).catch(() => {});
      await sleepMs(500);
    }

    if (env.slssteam_wrapper && fs.existsSync(env.slssteam_wrapper)) {
      const err = await spawnDetached(env.slssteam_wrapper);
      if (err) throw AppError.backend(`Failed to launch wrapper: ${err}`);
      return `Launched via ${env.slssteam_wrapper}`;
    }

    if (env.is_flatpak) {
      const err = await spawnDetached("flatpak", [
        "run",
        "com.valvesoftware.Steam",
      ]);
      if (err) throw AppError.backend(`Failed to launch Flatpak Steam: ${err}`);
      return "Launched Flatpak Steam";
    }

    const err = await spawnDetached("steam");
    if (err) throw AppError.backend(`Failed to launch Steam: ${err}`);
    return "Launched Steam";
  }

  if (process.platform === "win32") {
    await execFileAsync("taskkill", ["/F", "/IM", "steam.exe"], {
      windowsHide: true,
      timeout: 5000,
    }).catch(() => {});
    await sleepMs(800);

    if (cfg.active_backend === "greenluma" && cfg.greenluma_dir) {
      const injector = path.join(cfg.greenluma_dir, "DLLInjector.exe");
      if (fs.existsSync(injector)) {
        const err = await spawnDetached(injector, [], cfg.greenluma_dir);
        if (err) throw AppError.backend(`Failed to launch DLLInjector: ${err}`);
        return `Launched GreenLuma (${injector})`;
      }
    }

    const exe = path.join(env.root_dir, "steam.exe");
    const err = await spawnDetached(exe);
    if (err) throw AppError.backend(`Failed to launch steam.exe: ${err}`);
    return `Launched ${exe}`;
  }

  throw AppError.backend("Unsupported platform");
}
