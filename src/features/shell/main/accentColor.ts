import { execFile, spawn } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

const XDG_PORTAL_ARGS = [
  "--session",
  "--dest",
  "org.freedesktop.portal.Desktop",
  "--object-path",
  "/org/freedesktop/portal/desktop",
];

let cachedAccentHex: string | null | undefined;
let electronPromise: Promise<typeof import("electron")> | null = null;
const loadElectron = () => (electronPromise ??= import("electron"));

const rgbToHex = (channels: number[]) =>
  `#${channels.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`;

export function normalizeHexAccent(
  raw: string | null | undefined,
): string | null {
  const match = raw?.trim().match(/^#?([0-9a-f]{6})(?:[0-9a-f]{2})?$/i);
  return match ? `#${match[1].toLowerCase()}` : null;
}

export function parseLinuxPortalAccent(output: string): string | null {
  const match = output.match(
    /\(\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*,\s*([0-9.eE+-]+)\s*\)/,
  );
  if (!match) return null;
  const normalized = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (
    normalized.some(
      (value) => !Number.isFinite(value) || value < 0 || value > 1,
    )
  ) {
    return null;
  }
  return rgbToHex(
    normalized.map((value) =>
      Math.max(0, Math.min(255, Math.round(value * 255))),
    ),
  );
}

export function parseKdeGlobalsAccent(content: string): string | null {
  let inGeneralSection = false;
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.startsWith("[") && line.endsWith("]")) {
      inGeneralSection = line.toLowerCase() === "[general]";
      continue;
    }
    if (!inGeneralSection) continue;
    const match = line.match(
      /^AccentColor\s*=\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)$/i,
    );
    if (!match) continue;
    const channels = [Number(match[1]), Number(match[2]), Number(match[3])];
    return channels.some((value) => value < 0 || value > 255)
      ? null
      : rgbToHex(channels);
  }
  return null;
}

export async function getSystemAccentColor(): Promise<string | null> {
  if (cachedAccentHex !== undefined) return cachedAccentHex;

  if (process.platform === "win32" || process.platform === "darwin") {
    try {
      const { systemPreferences } = await loadElectron();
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
          ...XDG_PORTAL_ARGS,
          "--method",
          "org.freedesktop.portal.Settings.Read",
          "org.freedesktop.appearance",
          "accent-color",
        ],
        { timeout: 2000, encoding: "utf8" },
      );
      const portalHex = parseLinuxPortalAccent(stdout);
      if (portalHex) {
        cachedAccentHex = portalHex;
        return portalHex;
      }
    } catch {}

    const kdeGlobalsPath = path.join(
      process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config"),
      "kdeglobals",
    );
    const kdeContent = await fsp
      .readFile(kdeGlobalsPath, "utf8")
      .catch(() => null);
    cachedAccentHex = kdeContent ? parseKdeGlobalsAccent(kdeContent) : null;
    return cachedAccentHex;
  }

  return null;
}

export function subscribeSystemAccentColor(
  onChange: (hex: string | null) => void,
): () => void {
  if (process.platform === "win32" || process.platform === "darwin") {
    let disposed = false;
    let removeListener: (() => void) | null = null;
    void loadElectron()
      .then(({ systemPreferences }) => {
        if (disposed) return;
        const handler = (_event: Electron.Event, color: string) => {
          cachedAccentHex = normalizeHexAccent(color);
          onChange(cachedAccentHex);
        };
        systemPreferences.on("accent-color-changed", handler);
        removeListener = () =>
          systemPreferences.removeListener("accent-color-changed", handler);
      })
      .catch(() => {});
    return () => {
      disposed = true;
      removeListener?.();
    };
  }

  if (process.platform === "linux") {
    try {
      const monitor = spawn("gdbus", ["monitor", ...XDG_PORTAL_ARGS], {
        stdio: ["ignore", "pipe", "ignore"],
      });
      let buffer = "";
      monitor.stdout?.on("data", (chunk: Buffer) => {
        buffer = (buffer + chunk.toString("utf8")).slice(-16384);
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
      monitor.on("error", () => {});
      return () => monitor.kill();
    } catch {}
  }

  return () => {};
}
