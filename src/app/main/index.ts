import path from "node:path";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { app, BrowserWindow, Menu, protocol } from "electron";
import { type AppContainer, createAppContainer } from "./container.ts";
import { registerAllIpc } from "./ipc.ts";

// Keep native Wayland GPU rendering while disabling Vulkan conflicts and unused Chromium services.
const disabledFeatures = new Set(
  (app.commandLine.getSwitchValue("disable-features") || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean),
);
disabledFeatures.add("MediaRouter");
disabledFeatures.add("SpareRendererForSitePerProcess");
disabledFeatures.add("BackForwardCache");
disabledFeatures.add("HardwareMediaKeyHandling");
disabledFeatures.add("AutofillServerCommunication");
disabledFeatures.add("Translate");
disabledFeatures.add("OptimizationHints");
disabledFeatures.add("MediaFeeds");
disabledFeatures.add("InterestFeedContentSuggestions");
if (process.platform === "linux") {
  disabledFeatures.add("Vulkan");
}
app.commandLine.appendSwitch(
  "disable-features",
  Array.from(disabledFeatures).join(","),
);
app.commandLine.appendSwitch("disable-background-networking");
app.commandLine.appendSwitch("disable-component-update");
app.commandLine.appendSwitch("disable-domain-reliability");
app.commandLine.appendSwitch("disable-sync");
app.commandLine.appendSwitch("disable-default-apps");
app.commandLine.appendSwitch("disable-extensions");
app.commandLine.appendSwitch("no-pings");
app.commandLine.appendSwitch("js-flags", "--max-old-space-size=256");
app.commandLine.appendSwitch("disk-cache-size", String(16 * 1024 * 1024));

// Must be called before app.whenReady()
protocol.registerSchemesAsPrivileged([
  {
    scheme: "cover",
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let container: AppContainer | null = null;
let unsubscribeAccent: (() => void) | null = null;

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });
}

function sendEvent(channel: string, payload?: unknown): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (payload === undefined) {
    mainWindow.webContents.send(channel);
  } else {
    mainWindow.webContents.send(channel, payload);
  }
}

function createWindow(
  darkTheme: boolean,
  onIdleTrim: () => void,
  onFirstShow?: () => void,
): BrowserWindow {
  const win = new BrowserWindow({
    title: "Free Steam",
    width: 1240,
    height: 780,
    minWidth: 960,
    minHeight: 620,
    resizable: true,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: darkTheme ? "#111318" : "#ffffff",
    webPreferences: {
      preload: path.join(import.meta.dirname, "../preload/index.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      webgl: false,
      backgroundThrottling: true,
      v8CacheOptions: "code",
    },
  });

  let showTimer: ReturnType<typeof setTimeout> | null = null;
  const clearShowTimer = () => {
    if (showTimer) {
      clearTimeout(showTimer);
      showTimer = null;
    }
  };
  let firstShowHandled = false;
  const showOnce = () => {
    clearShowTimer();
    if (!win.isDestroyed() && !win.isVisible()) {
      win.show();
    }
    if (!firstShowHandled) {
      firstShowHandled = true;
      onFirstShow?.();
    }
  };
  win.once("ready-to-show", showOnce);
  showTimer = setTimeout(showOnce, 1500);
  showTimer.unref?.();

  let idleTimer: ReturnType<typeof setTimeout> | null = null;
  const clearIdleTimer = () => {
    if (idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = null;
    }
  };
  const trimNow = () => {
    clearIdleTimer();
    onIdleTrim();
    if (!win.isDestroyed()) {
      void win.webContents.session.clearCache().catch(() => {});
      if (!win.webContents.isDestroyed()) {
        win.webContents.send(IPC_CHANNELS.events.memoryTrim);
      }
    }
  };

  win.on("minimize", trimNow);
  win.on("blur", () => {
    clearIdleTimer();
    idleTimer = setTimeout(trimNow, 90_000);
    idleTimer.unref?.();
  });
  win.on("focus", clearIdleTimer);
  win.on("restore", clearIdleTimer);
  win.on("closed", () => {
    clearShowTimer();
    clearIdleTimer();
    if (mainWindow === win) mainWindow = null;
  });

  const devUrl = process.env.ELECTRON_RENDERER_URL;
  if (devUrl) {
    void win.loadURL(devUrl);
  } else {
    void win.loadFile(path.join(import.meta.dirname, "../renderer/index.html"));
  }

  return win;
}

void app.whenReady().then(() => {
  if (!gotLock) return;

  Menu.setApplicationMenu(null);
  const appContainer = createAppContainer();
  container = appContainer;

  appContainer.setEventSink({
    taskUpdated: (task) => sendEvent(IPC_CHANNELS.events.taskUpdated, task),
    tasksCleared: (remaining) =>
      sendEvent(IPC_CHANNELS.events.tasksCleared, remaining),
    libraryUpdated: () => sendEvent(IPC_CHANNELS.events.libraryUpdated),
    accentColorChanged: (hex) =>
      sendEvent(IPC_CHANNELS.events.accentColorChanged, hex),
  });

  const attachAccentSubscription = () => {
    if (!container || unsubscribeAccent) return;
    const current = container;
    unsubscribeAccent = current.subscribeAccentColor((hex) => {
      current.emitAccentColorChanged(hex);
    });
  };

  protocol.handle("cover", async (request) => {
    let appId = 0;
    try {
      const raw = new URL(request.url).pathname.replace(/^\/+|\/+$/g, "");
      if (/^\d+$/.test(raw)) appId = Number(raw);
    } catch {
      appId = 0;
    }

    if (!Number.isInteger(appId) || appId <= 0) {
      return new Response("invalid app_id", {
        status: 400,
        headers: {
          "content-type": "text/plain",
          "cache-control": "no-store",
        },
      });
    }

    try {
      const bytes = await appContainer.covers.getOrFetch(
        appId,
        appContainer.http,
        appContainer.proxyUrl(),
      );
      const body = (bytes.byteOffset === 0 &&
      bytes.byteLength === bytes.buffer.byteLength
        ? bytes
        : bytes.subarray(0, bytes.byteLength)) as unknown as ArrayBuffer;
      return new Response(body, {
        status: 200,
        headers: {
          "content-type": "image/jpeg",
          // Main process CoverCache owns caching; prevent duplicate Chromium disk cache copy.
          "cache-control": "private, no-store",
        },
      });
    } catch {
      return new Response("cover not found", {
        status: 404,
        headers: {
          "content-type": "text/plain",
          "cache-control": "no-store",
        },
      });
    }
  });

  registerAllIpc(appContainer, () => mainWindow);
  mainWindow = createWindow(
    appContainer.configRef().dark_theme !== false,
    () => appContainer.trimMemory(),
    attachAccentSubscription,
  );

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0 && container) {
      const current = container;
      mainWindow = createWindow(
        current.configRef().dark_theme !== false,
        () => current.trimMemory(),
        attachAccentSubscription,
      );
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

app.on("before-quit", () => {
  unsubscribeAccent?.();
  unsubscribeAccent = null;
  container?.dispose();
  container = null;
});
