import path from "node:path";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { app, BrowserWindow } from "electron";
import windowIcon from "../../../build/icon.png?asset";

export interface MainWindowOptions {
  darkTheme: boolean;
  onReadyToShow: () => void;
  onTrimMemory: () => void;
  onClosed: (win: BrowserWindow) => void;
}

const SHOW_FALLBACK_DELAY_MS = 1500;
const BLUR_IDLE_TRIM_DELAY_MS = 90_000;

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

  const clearTimer = (timer: ReturnType<typeof setTimeout> | null) => {
    if (timer) clearTimeout(timer);
    return null;
  };

  const revealWindow = () => {
    showFallbackTimer = clearTimer(showFallbackTimer);
    if (!window.isDestroyed() && !window.isVisible()) window.show();
    options.onReadyToShow();
  };

  const trimMemoryNow = () => {
    idleTrimTimer = clearTimer(idleTrimTimer);
    options.onTrimMemory();
    if (!window.isDestroyed()) {
      void window.webContents.session.clearCache().catch(() => {});
      if (!window.webContents.isDestroyed()) {
        window.webContents.send(IPC_CHANNELS.events.memoryTrim);
      }
    }
  };

  window.once("ready-to-show", revealWindow);
  showFallbackTimer = setTimeout(revealWindow, SHOW_FALLBACK_DELAY_MS);
  showFallbackTimer.unref?.();

  window.on("minimize", trimMemoryNow);
  window.on("blur", () => {
    idleTrimTimer = clearTimer(idleTrimTimer);
    idleTrimTimer = setTimeout(trimMemoryNow, BLUR_IDLE_TRIM_DELAY_MS);
    idleTrimTimer.unref?.();
  });
  window.on("focus", () => {
    idleTrimTimer = clearTimer(idleTrimTimer);
  });
  window.on("restore", () => {
    idleTrimTimer = clearTimer(idleTrimTimer);
  });
  window.on("closed", () => {
    showFallbackTimer = clearTimer(showFallbackTimer);
    idleTrimTimer = clearTimer(idleTrimTimer);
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
