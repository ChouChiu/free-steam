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
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { app, BrowserWindow, Menu, protocol } from "electron";
import chromiumFlags from "./chromiumFlags.json";
import { createMainContainer } from "./container.ts";
import { registerCoverProtocol } from "./coverProtocol.ts";
import { createMainWindow } from "./window.ts";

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
  mergeFeatureSwitch("enable-features", chromiumFlags.enabledFeatures);
  mergeFeatureSwitch("disable-features", [
    ...chromiumFlags.disabledFeatures,
    ...(process.platform === "linux"
      ? chromiumFlags.linuxDisabledFeatures
      : []),
  ]);
  for (const switchName of chromiumFlags.switches) {
    app.commandLine.appendSwitch(switchName);
  }
  if (process.platform === "linux") {
    for (const switchName of chromiumFlags.linuxSwitches) {
      app.commandLine.appendSwitch(switchName);
    }
  }
  for (const [key, value] of Object.entries(chromiumFlags.valueSwitches)) {
    app.commandLine.appendSwitch(key, value);
  }
  app.commandLine.appendSwitch("js-flags", chromiumFlags.jsFlags);
}

configureChromiumFlags();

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
  Menu.setApplicationMenu(null);

  const container = createMainContainer(sendToRenderer);
  let unsubscribeAccent: (() => void) | null = null;

  disposeApplication = () => {
    unsubscribeAccent?.();
    unsubscribeAccent = null;
    container.dispose();
  };

  registerCoverProtocol(container);

  const ipcRegistrars = [
    registerLibraryIpc,
    registerDiscoverIpc,
    registerTasksIpc,
    registerPackagesIpc,
    registerSourcesIpc,
    registerBackendsIpc,
    registerSettingsIpc,
  ];
  for (const register of ipcRegistrars) register(container);
  registerSystemIpc(() => mainWindow);

  const openMainWindow = () =>
    createMainWindow({
      darkTheme: container.configRef().dark_theme !== false,
      onReadyToShow: () => {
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
