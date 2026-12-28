import path from "node:path";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { app, BrowserWindow } from "electron";
import windowIcon from "../../../build/icon.png?asset";

export type WindowShowReason = "ready-to-show" | "fallback";

export interface MainWindowOptions {
  darkTheme: boolean;
  onReveal: (reason: WindowShowReason) => void;
  onTrimMemory: () => void;
  onClosed: (win: BrowserWindow) => void;
}

const SHOW_FALLBACK_DELAY_MS = 1500;
const HIDDEN_IDLE_TRIM_DELAY_MS = 90_000;
const TITLEBAR_OVERLAY_HEIGHT = 51;

export const SUPPORTS_TITLEBAR_OVERLAY =
  process.platform === "win32" || process.platform === "linux";

export const DARK_WINDOW_BG = "#0c1015";
export const LIGHT_WINDOW_BG = "#ffffff";

export function getTitleBarOverlay(darkTheme: boolean) {
  return {
    color: darkTheme ? DARK_WINDOW_BG : LIGHT_WINDOW_BG,
    symbolColor: darkTheme ? "#c8cdd6" : "#1f2328",
    height: TITLEBAR_OVERLAY_HEIGHT,
  };
}

export function createMainWindow(options: MainWindowOptions): BrowserWindow {
  const window = new BrowserWindow({
    title: "Free Steam",
    ...(process.platform === "darwin" ? {} : { icon: windowIcon }),
    ...(SUPPORTS_TITLEBAR_OVERLAY
      ? {
          titleBarStyle: "hidden" as const,
          titleBarOverlay: getTitleBarOverlay(options.darkTheme),
        }
      : {}),
    width: 1240,
    height: 780,
    minWidth: 960,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: options.darkTheme ? DARK_WINDOW_BG : LIGHT_WINDOW_BG,
    webPreferences: {
      preload: path.join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webgl: false,
      devTools: !app.isPackaged,
      backgroundThrottling: true,
      v8CacheOptions: "code",
    },
  });

  let showFallbackTimer: ReturnType<typeof setTimeout> | null = null;
  let idleTrimTimer: ReturnType<typeof setTimeout> | null = null;
  let revealed = false;
  let trimmedWhileHidden = false;

  const clearTimer = (timer: ReturnType<typeof setTimeout> | null) => {
    if (timer) clearTimeout(timer);
    return null;
  };

  const revealWindow = (reason: WindowShowReason) => {
    if (revealed || window.isDestroyed()) return;
    revealed = true;
    showFallbackTimer = clearTimer(showFallbackTimer);
    if (!window.isVisible()) window.show();
    options.onReveal(reason);
  };

  const scheduleIdleTrim = () => {
    if (!revealed || idleTrimTimer || trimmedWhileHidden) return;
    idleTrimTimer = setTimeout(() => {
      idleTrimTimer = null;
      if (
        window.isDestroyed() ||
        (window.isVisible() && !window.isMinimized())
      ) {
        return;
      }
      trimmedWhileHidden = true;
      options.onTrimMemory();
      if (!window.webContents.isDestroyed()) {
        window.webContents.send(IPC_CHANNELS.events.memoryTrim);
      }
    }, HIDDEN_IDLE_TRIM_DELAY_MS);
    idleTrimTimer.unref?.();
  };

  window.once("ready-to-show", () => revealWindow("ready-to-show"));
  showFallbackTimer = setTimeout(
    () => revealWindow("fallback"),
    SHOW_FALLBACK_DELAY_MS,
  );
  showFallbackTimer.unref?.();

  const cancelIdleTrim = () => {
    idleTrimTimer = clearTimer(idleTrimTimer);
    trimmedWhileHidden = false;
  };
  window.on("minimize", scheduleIdleTrim);
  window.on("hide", scheduleIdleTrim);
  window.on("show", cancelIdleTrim);
  window.on("restore", cancelIdleTrim);
  window.on("closed", () => {
    showFallbackTimer = clearTimer(showFallbackTimer);
    cancelIdleTrim();
    options.onClosed(window);
  });

  const devServerUrl = process.env.ELECTRON_RENDERER_URL;
  void (devServerUrl
    ? window.loadURL(devServerUrl)
    : window.loadFile(
        path.join(import.meta.dirname, "../renderer/index.html"),
      ));

  return window;
}
