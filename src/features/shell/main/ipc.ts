import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  externalUrlSchema,
  openDialogOptionsSchema,
  saveDialogOptionsSchema,
} from "@shared/ipc/schemas.ts";
import { validateExternalUrl } from "@shared/main/net.ts";
import { type BrowserWindow, dialog, ipcMain, shell } from "electron";
import { getSystemAccentColor } from "./accentColor.ts";

export function registerSystemIpc(
  getMainWindow: () => BrowserWindow | null,
): void {
  ipcMain.handle(
    IPC_CHANNELS.system.openDialog,
    async (_event, rawOptions?: unknown): Promise<string | null> => {
      const options = openDialogOptionsSchema.parse(rawOptions);
      const properties: Electron.OpenDialogOptions["properties"] = [
        options?.directory ? "openDirectory" : "openFile",
      ];
      if (options?.multiple) {
        properties.push("multiSelections");
      }
      const win = getMainWindow();
      const dialogOpts = {
        properties,
        defaultPath: options?.defaultPath,
        filters: options?.filters,
      };
      const result = win
        ? await dialog.showOpenDialog(win, dialogOpts)
        : await dialog.showOpenDialog(dialogOpts);
      if (result.canceled || result.filePaths.length === 0) return null;
      return result.filePaths[0] ?? null;
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.system.saveDialog,
    async (_event, rawOptions?: unknown): Promise<string | null> => {
      const options = saveDialogOptionsSchema.parse(rawOptions);
      const win = getMainWindow();
      const dialogOpts = {
        defaultPath: options?.defaultPath,
        filters: options?.filters,
      };
      const result = win
        ? await dialog.showSaveDialog(win, dialogOpts)
        : await dialog.showSaveDialog(dialogOpts);
      if (result.canceled || !result.filePath) return null;
      return result.filePath;
    },
  );

  ipcMain.handle(
    IPC_CHANNELS.system.openExternalUrl,
    async (_event, rawUrl: unknown): Promise<void> => {
      const validUrl = validateExternalUrl(externalUrlSchema.parse(rawUrl));
      await shell.openExternal(validUrl);
    },
  );

  ipcMain.handle(IPC_CHANNELS.system.getAccentColor, () => {
    return getSystemAccentColor();
  });
}
