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

export function createMainWindow(options: MainWindowOptions): BrowserWindow {
  const window = new BrowserWindow({
    title: "Free Steam",
    ...(process.platform === "darwin" ? {} : { icon: windowIcon }),
    width: 1240,
    height: 780,
    minWidth: 960,
    minHeight: 620,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: options.darkTheme ? "#111318" : "#ffffff",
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
