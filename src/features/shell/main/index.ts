import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  externalUrlSchema,
  openDialogOptionsSchema,
  saveDialogOptionsSchema,
} from "@shared/ipc/schemas.ts";
import { validateExternalUrl } from "@shared/main/net.ts";
import { type BrowserWindow, dialog, ipcMain, shell } from "electron";
import {
  getSystemAccentColor,
  subscribeSystemAccentColor,
} from "./accentColor.ts";

export { getSystemAccentColor, subscribeSystemAccentColor };

export function registerSystemIpc(getWindow: () => BrowserWindow | null): void {
  const channels = IPC_CHANNELS.system;

  ipcMain.handle(channels.openDialog, async (_event, rawOptions?: unknown) => {
    const options = openDialogOptionsSchema.parse(rawOptions);
    const dialogOptions: Electron.OpenDialogOptions = {
      properties: [
        options?.directory ? "openDirectory" : "openFile",
        ...(options?.multiple ? (["multiSelections"] as const) : []),
      ],
      defaultPath: options?.defaultPath,
      filters: options?.filters,
    };
    const win = getWindow();
    const result = await (win
      ? dialog.showOpenDialog(win, dialogOptions)
      : dialog.showOpenDialog(dialogOptions));
    return result.canceled ? null : (result.filePaths[0] ?? null);
  });

  ipcMain.handle(channels.saveDialog, async (_event, rawOptions?: unknown) => {
    const options = saveDialogOptionsSchema.parse(rawOptions);
    const dialogOptions = {
      defaultPath: options?.defaultPath,
      filters: options?.filters,
    };
    const win = getWindow();
    const result = await (win
      ? dialog.showSaveDialog(win, dialogOptions)
      : dialog.showSaveDialog(dialogOptions));
    return result.canceled ? null : (result.filePath ?? null);
  });

  ipcMain.handle(channels.openExternalUrl, async (_event, rawUrl: unknown) => {
    await shell.openExternal(
      validateExternalUrl(externalUrlSchema.parse(rawUrl)),
    );
  });

  ipcMain.handle(channels.getAccentColor, () => getSystemAccentColor());
}
