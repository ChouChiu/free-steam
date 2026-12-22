import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createSteamEnvironment } from "./detect.ts";
import {
  buildCleanLaunchEnv,
  resolveLinuxLaunchCommand,
  resolveLinuxShutdownCommand,
  restartSteamLinuxWithOps,
} from "./process.ts";

describe("steam/process", () => {
  test("buildCleanLaunchEnv strips Electron and AppImage variables while preserving desktop session", () => {
    const cleaned = buildCleanLaunchEnv({
      HOME: "/home/tester",
      DISPLAY: ":0",
      WAYLAND_DISPLAY: "wayland-0",
      ELECTRON_RUN_AS_NODE: "1",
      NODE_OPTIONS: "--max-old-space-size=256",
      APPIMAGE: "/tmp/free-steam.AppImage",
      LD_PRELOAD: "/tmp/hook.so",
      LD_AUDIT: "/tmp/SLSsteam.so",
      LD_LIBRARY_PATH: "/tmp/.mount_free-steam/usr/lib",
    });

    expect(cleaned.HOME).toBe("/home/tester");
    expect(cleaned.DISPLAY).toBe(":0");
    expect(cleaned.WAYLAND_DISPLAY).toBe("wayland-0");
    expect(cleaned.ELECTRON_RUN_AS_NODE).toBeUndefined();
    expect(cleaned.NODE_OPTIONS).toBeUndefined();
    expect(cleaned.APPIMAGE).toBeUndefined();
    expect(cleaned.LD_PRELOAD).toBeUndefined();
    expect(cleaned.LD_AUDIT).toBeUndefined();
    expect(cleaned.LD_LIBRARY_PATH).toBeUndefined();
  });

  test("skips -shutdown completely when Steam is not running and launches immediately", async () => {
    const env = createSteamEnvironment("/tmp/fake-steam", false);
    const events: string[] = [];

    const result = await restartSteamLinuxWithOps(env, {
      isSteamAlive: async () => false,
      sendGracefulShutdown: async () => {
        events.push("shutdown");
      },
      signalProcesses: async (sig) => {
        events.push(`signal:${sig}`);
      },
      launchSteam: async () => {
        events.push("launch");
        return "Launched Steam";
      },
      sleep: async () => {},
    });

    expect(result).toBe("Launched Steam");
    expect(events).toEqual(["launch"]);
  });

  test("escalates graceful -> TERM -> KILL and waits for full exit before relaunching", async () => {
    const env = createSteamEnvironment("/tmp/fake-steam", false);
    const events: string[] = [];
    let alive = true;

    const result = await restartSteamLinuxWithOps(env, {
      isSteamAlive: async () => alive,
      sendGracefulShutdown: async () => {
        events.push("shutdown");
      },
      signalProcesses: async (sig) => {
        events.push(`signal:${sig}`);
        if (sig === "KILL") alive = false;
      },
      launchSteam: async () => {
        expect(alive).toBe(false);
        events.push("launch");
        return "Launched via wrapper";
      },
      sleep: async () => {},
      gracefulTimeoutMs: 0,
      termTimeoutMs: 0,
      killTimeoutMs: 100,
    });

    expect(result).toBe("Launched via wrapper");
    expect(events).toEqual([
      "shutdown",
      "signal:TERM",
      "signal:KILL",
      "launch",
    ]);
  });

  test("resolves vanilla steam.sh for shutdown and wrapper for launch", () => {
    const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-steam-proc-"));
    try {
      const steamRoot = path.join(tempDir, "Steam");
      fs.mkdirSync(steamRoot, { recursive: true });
      const steamSh = path.join(steamRoot, "steam.sh");
      fs.writeFileSync(steamSh, "#!/bin/sh\nexit 0\n", { mode: 0o755 });

      const wrapper = path.join(tempDir, "wrapper-steam");
      fs.writeFileSync(wrapper, "#!/bin/sh\nexit 0\n", { mode: 0o755 });

      const env = {
        ...createSteamEnvironment(steamRoot, false),
        slssteam_wrapper: wrapper,
      };

      expect(resolveLinuxShutdownCommand(env, tempDir)).toEqual({
        command: steamSh,
        args: ["-shutdown"],
      });
      expect(resolveLinuxLaunchCommand(env, tempDir)).toMatchObject({
        command: wrapper,
        args: [],
        label: "wrapper",
      });

      const flatpakEnv = {
        ...createSteamEnvironment(steamRoot, true),
        slssteam_wrapper: null,
      };
      expect(resolveLinuxShutdownCommand(flatpakEnv, tempDir)).toEqual({
        command: "flatpak",
        args: ["run", "com.valvesoftware.Steam", "-shutdown"],
      });
      expect(resolveLinuxLaunchCommand(flatpakEnv, tempDir)).toMatchObject({
        command: "flatpak",
        args: ["run", "com.valvesoftware.Steam"],
      });
    } finally {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });
});
