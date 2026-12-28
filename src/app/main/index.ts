import { performance } from "node:perf_hooks";
import { registerBackendsIpc } from "@features/backends/main/index.ts";
import { registerDiscoverIpc } from "@features/discover/main/index.ts";
import { registerLibraryIpc } from "@features/library/main/index.ts";
import { registerPackagesIpc } from "@features/packages/main/index.ts";
import { registerSettingsIpc } from "@features/settings/main/index.ts";
import {
  registerSystemIpc,
  subscribeSystemAccentColor,
} from "@features/shell/main/index.ts";
import { registerSourcesIpc } from "@features/sources/main/index.ts";
import { registerTasksIpc } from "@features/tasks/main/index.ts";
import {
  AppUpdaterService,
  createElectronUpdateEnv,
  registerUpdaterIpc,
} from "@features/updater/main/index.ts";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { app, BrowserWindow, Menu, nativeTheme, protocol } from "electron";
import chromiumFlags from "./chromiumFlags.json";
import { createMainContainer } from "./container.ts";
import { registerCoverProtocol } from "./coverProtocol.ts";
import {
  createMainWindow,
  DARK_WINDOW_BG,
  getTitleBarOverlay,
  LIGHT_WINDOW_BG,
  SUPPORTS_TITLEBAR_OVERLAY,
} from "./window.ts";

const MAIN_ENTRY_MS = performance.now();
const BENCH_STARTUP = process.env.FREESTEAM_BENCH_STARTUP === "1";

function mergeFeatureSwitch(switchName: string, features: string[]): void {
  const existing = (app.commandLine.getSwitchValue(switchName) || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  const merged = new Set([...existing, ...features]);
  if (merged.size > 0) {
    app.commandLine.appendSwitch(switchName, [...merged].join(","));
  }
}

function configureChromiumFlags(): void {
  const isLinux = process.platform === "linux";
  mergeFeatureSwitch("enable-features", [
    ...chromiumFlags.enabledFeatures,
    ...(isLinux ? chromiumFlags.linuxEnabledFeatures : []),
  ]);
  mergeFeatureSwitch("disable-features", [
    ...chromiumFlags.disabledFeatures,
    ...(isLinux ? chromiumFlags.linuxDisabledFeatures : []),
  ]);
  for (const switchName of [
    ...chromiumFlags.switches,
    ...(isLinux ? chromiumFlags.linuxSwitches : []),
  ]) {
    app.commandLine.appendSwitch(switchName);
  }
  const valueSwitches = {
    ...chromiumFlags.valueSwitches,
    ...(isLinux ? chromiumFlags.linuxValueSwitches : {}),
  };
  for (const [key, value] of Object.entries(valueSwitches)) {
    app.commandLine.appendSwitch(key, value);
  }
  app.commandLine.appendSwitch("js-flags", chromiumFlags.jsFlags);
}

configureChromiumFlags();

if (process.platform === "win32") {
  app.setAppUserModelId("io.freesteam.app");
}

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
let disposeApplication: (() => void) | null = null;

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
}

function sendToRenderer(channel: string, payload?: unknown): void {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (payload === undefined) mainWindow.webContents.send(channel);
  else mainWindow.webContents.send(channel, payload);
}

void app.whenReady().then(() => {
  if (!hasSingleInstanceLock) return;
  const appReadyMs = performance.now();
  Menu.setApplicationMenu(null);

  const container = createMainContainer(sendToRenderer);
  const updater = new AppUpdaterService({
    http: container.http,
    configRef: container.configRef,
    emitState: (state) =>
      sendToRenderer(IPC_CHANNELS.events.appUpdateState, state),
    env: createElectronUpdateEnv(),
    quitApp: () => app.quit(),
  });
  let unsubscribeAccent: (() => void) | null = null;
  let warmedUp = false;

  disposeApplication = () => {
    unsubscribeAccent?.();
    unsubscribeAccent = null;
    updater.dispose();
    container.dispose();
  };

  registerCoverProtocol(container);

  const syncWindowTheme = (darkTheme: boolean) => {
    nativeTheme.themeSource = darkTheme ? "dark" : "light";
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.setBackgroundColor(
        darkTheme ? DARK_WINDOW_BG : LIGHT_WINDOW_BG,
      );
      if (SUPPORTS_TITLEBAR_OVERLAY) {
        mainWindow.setTitleBarOverlay(getTitleBarOverlay(darkTheme));
      }
    }
  };
  syncWindowTheme(container.configRef().dark_theme !== false);

  const ipcRegistrars = [
    registerLibraryIpc,
    registerDiscoverIpc,
    registerTasksIpc,
    registerPackagesIpc,
    registerSourcesIpc,
    registerBackendsIpc,
  ];
  for (const register of ipcRegistrars) register(container);
  registerSettingsIpc({ ...container, onThemeChange: syncWindowTheme });
  registerUpdaterIpc({ updater });
  registerSystemIpc(() => mainWindow);

  const openMainWindow = () =>
    createMainWindow({
      darkTheme: container.configRef().dark_theme !== false,
      onReveal: (showReason) => {
        if (BENCH_STARTUP && !warmedUp) {
          const windowShownMs = +performance.now().toFixed(1);
          const metrics = {
            mainEntryMs: +MAIN_ENTRY_MS.toFixed(1),
            appReadyMs: +appReadyMs.toFixed(1),
            windowShownMs,
            readyToShowMs:
              showReason === "ready-to-show" ? windowShownMs : null,
            showReason,
          };
          console.log(`[bench:startup] ${JSON.stringify(metrics)}`);
        }
        if (!warmedUp) {
          warmedUp = true;
          void container.http
            .warmup(container.configRef().proxy_url)
            .catch(() => undefined);
          if (!BENCH_STARTUP) {
            updater.scheduleSilentCheck(5_000);
          }
        }
        unsubscribeAccent ??= subscribeSystemAccentColor((hex) =>
          sendToRenderer(IPC_CHANNELS.events.accentColorChanged, hex),
        );
      },
      onTrimMemory: container.trimMemory,
      onClosed: (closedWin) => {
        if (mainWindow === closedWin) mainWindow = null;
      },
    });

  mainWindow = openMainWindow();
  app.on("activate", () => {
    if (!BrowserWindow.getAllWindows().length) mainWindow = openMainWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  disposeApplication?.();
  disposeApplication = null;
});
