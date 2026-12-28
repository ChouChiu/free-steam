import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { app, ipcMain } from "electron";
import type { UpdateRuntimeEnv } from "./applyScript.ts";
import type { AppUpdaterService } from "./service.ts";

export function createElectronUpdateEnv(): UpdateRuntimeEnv {
  return {
    isPackaged: app.isPackaged,
    platform: process.platform,
    appPath: app.getAppPath(),
    execPath: process.execPath,
    pid: process.pid,
    appImagePath: process.env.APPIMAGE || null,
    electronVersion: process.versions.electron ?? "",
    appVersion: app.getVersion(),
  };
}

export function registerUpdaterIpc(deps: { updater: AppUpdaterService }): void {
  const channels = IPC_CHANNELS.updater;
  ipcMain.handle(channels.getState, () => deps.updater.getState());
  ipcMain.handle(channels.check, () => deps.updater.check({ silent: false }));
  ipcMain.handle(channels.download, () => deps.updater.download());
  ipcMain.handle(channels.apply, () => deps.updater.apply());
}
