import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import type { DesktopApi } from "@shared/ipc/contract.ts";
import { contextBridge, ipcRenderer, webFrame, webUtils } from "electron";

function createEventSubscriber(channel: string) {
  return (callback: (payload: unknown) => void) => {
    const listener = (_event: Electron.IpcRendererEvent, payload: unknown) => {
      callback(payload);
    };
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  };
}

const desktopApi: Record<string, Record<string, unknown>> = {};

for (const [namespace, methods] of Object.entries(IPC_CHANNELS)) {
  if (namespace === "events") continue;
  desktopApi[namespace] = Object.fromEntries(
    Object.entries(methods).map(([methodName, channel]) => [
      methodName,
      (...args: unknown[]) => ipcRenderer.invoke(channel, ...args),
    ]),
  );
}

desktopApi.system.getPathForFile = (file: File) =>
  webUtils.getPathForFile(file);
desktopApi.system.clearRendererCache = () => webFrame.clearCache();

desktopApi.events = Object.fromEntries(
  Object.entries(IPC_CHANNELS.events).map(([eventName, channel]) => [
    `on${eventName[0].toUpperCase()}${eventName.slice(1)}`,
    createEventSubscriber(channel),
  ]),
);

contextBridge.exposeInMainWorld("api", desktopApi as unknown as DesktopApi);
