import { execFile, spawn } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const MAX_MONITOR_BUFFER_BYTES = 16 * 1024;
let cachedAccentHex: string | null | undefined;
let electronModulePromise: Promise<typeof import("electron")> | null = null;

function getElectron(): Promise<typeof import("electron")> {
  if (!electronModulePromise) {
    electronModulePromise = import("electron");
  }
  return electronModulePromise;
}

/**
 * Normalizes Electron's `rrggbbaa` / `#rrggbb` accent color string into lowercase `#rrggbb`.
 */
export function normalizeHexAccent(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  const clean = raw.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return `#${clean.toLowerCase()}`;
  }
  if (/^[0-9a-fA-F]{8}$/.test(clean)) {
    return `#${clean.slice(0, 6).toLowerCase()}`;
  }
  return null;
}

/**
 * Parses XDG Desktop Portal `org.freedesktop.appearance` `accent-color` gdbus output.
 * Matches both `Read` (`(<(r, g, b)>,)`) and `SettingChanged` monitor lines.
 */
export function parseLinuxPortalAccent(stdout: string): string | null {
  const match = stdout.match(
    /\(\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*\)/,
  );
  if (!match) return null;
  const values = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (values.some((v) => !Number.isFinite(v) || v < 0 || v > 1)) {
    return null;
  }
  const toByte = (v: number) =>
    Math.max(0, Math.min(255, Math.round(v * 255)))
      .toString(16)
      .padStart(2, "0");
  return `#${toByte(values[0])}${toByte(values[1])}${toByte(values[2])}`;
}

/**
 * Parses KDE `~/.config/kdeglobals` `[General]` `AccentColor=r,g,b`.
 */
export function parseKdeGlobalsAccent(content: string): string | null {
  const lines = content.split(/\r?\n/);
  let inGeneral = false;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (line.startsWith("[") && line.endsWith("]")) {
      inGeneral = line.toLowerCase() === "[general]";
      continue;
    }
    if (!inGeneral) continue;
    const match = line.match(
      /^AccentColor\s*=\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)$/i,
    );
    if (!match) continue;
    const channels = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (channels.some((c) => !Number.isInteger(c) || c < 0 || c > 255)) {
      return null;
    }
    return `#${channels.map((c) => c.toString(16).padStart(2, "0")).join("")}`;
  }
  return null;
}

async function readKdeGlobalsAccent(): Promise<string | null> {
  const configHome =
    process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  const filePath = path.join(configHome, "kdeglobals");
  try {
    const content = await fsp.readFile(filePath, "utf8");
    return parseKdeGlobalsAccent(content);
  } catch {
    return null;
  }
}

export async function getSystemAccentColor(): Promise<string | null> {
  if (cachedAccentHex !== undefined) {
    return cachedAccentHex;
  }
  if (process.platform === "win32" || process.platform === "darwin") {
    try {
      const { systemPreferences } = await getElectron();
      cachedAccentHex = normalizeHexAccent(systemPreferences.getAccentColor());
      return cachedAccentHex;
    } catch {
      return null;
    }
  }

  if (process.platform === "linux") {
    try {
      const { stdout } = await execFileAsync(
        "gdbus",
        [
          "call",
          "--session",
          "--dest",
          "org.freedesktop.portal.Desktop",
          "--object-path",
          "/org/freedesktop/portal/desktop",
          "--method",
          "org.freedesktop.portal.Settings.Read",
          "org.freedesktop.appearance",
          "accent-color",
        ],
        { timeout: 2000, encoding: "utf8" },
      );
      const parsed = parseLinuxPortalAccent(stdout);
      if (parsed) {
        cachedAccentHex = parsed;
        return parsed;
      }
    } catch {
      // Fall through to kdeglobals fallback
    }
    cachedAccentHex = await readKdeGlobalsAccent();
    return cachedAccentHex;
  }

  return null;
}

export function subscribeSystemAccentColor(
  onChange: (hex: string | null) => void,
): () => void {
  if (process.platform === "win32" || process.platform === "darwin") {
    let disposed = false;
    let cleanup: (() => void) | null = null;
    void getElectron()
      .then(({ systemPreferences }) => {
        if (disposed) return;
        const handler = (_event: Electron.Event, newColor: string) => {
          const normalized = normalizeHexAccent(newColor);
          cachedAccentHex = normalized;
          onChange(normalized);
        };
        systemPreferences.on("accent-color-changed", handler);
        cleanup = () => {
          systemPreferences.removeListener("accent-color-changed", handler);
        };
      })
      .catch(() => {});

    return () => {
      disposed = true;
      cleanup?.();
    };
  }

  if (process.platform === "linux") {
    try {
      const child = spawn(
        "gdbus",
        [
          "monitor",
          "--session",
          "--dest",
          "org.freedesktop.portal.Desktop",
          "--object-path",
          "/org/freedesktop/portal/desktop",
        ],
        { stdio: ["ignore", "pipe", "ignore"] },
      );
      let buffer = "";
      child.stdout?.on("data", (chunk: Buffer) => {
        buffer += chunk.toString("utf8");
        if (buffer.length > MAX_MONITOR_BUFFER_BYTES) {
          buffer = buffer.slice(-MAX_MONITOR_BUFFER_BYTES);
        }
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          if (
            line.includes("SettingChanged") &&
            line.includes("org.freedesktop.appearance") &&
            line.includes("accent-color")
          ) {
            const parsed = parseLinuxPortalAccent(line);
            if (parsed) {
              cachedAccentHex = parsed;
              onChange(parsed);
            } else {
              cachedAccentHex = undefined;
              void getSystemAccentColor().then(onChange);
            }
          }
        }
      });
      child.on("error", () => {
        // gdbus unavailable; initial read fallback already handled
      });
      return () => {
        child.kill();
      };
    } catch {
      return () => {};
    }
  }

  return () => {};
}
