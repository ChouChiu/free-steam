import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import type {
  DesktopApi,
  OpenDialogOptions,
  SaveDialogOptions,
} from "@shared/ipc/contract.ts";
import type {
  BackendId,
  SettingsPatch,
  TaskItem,
} from "@shared/types/index.ts";
import { contextBridge, ipcRenderer, webUtils } from "electron";

function bindEvent<T>(
  channel: string,
  handler: (payload: T) => void,
): () => void {
  const listener = (_event: Electron.IpcRendererEvent, payload: T) => {
    handler(payload);
  };
  ipcRenderer.on(channel, listener);
  return () => {
    ipcRenderer.removeListener(channel, listener);
  };
}

const api: DesktopApi = {
  library: {
    scan: () => ipcRenderer.invoke(IPC_CHANNELS.library.scan),
    updateDlcs: (appId, dlcIds) =>
      ipcRenderer.invoke(IPC_CHANNELS.library.updateDlcs, appId, dlcIds),
    uninstall: (appId) =>
      ipcRenderer.invoke(IPC_CHANNELS.library.uninstall, appId),
  },
  discover: {
    searchStore: (query) =>
      ipcRenderer.invoke(IPC_CHANNELS.discover.searchStore, query),
    getGameDetail: (appId, forceRefresh = false) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.discover.getGameDetail,
        appId,
        forceRefresh,
      ),
    getFeaturedFeed: () =>
      ipcRenderer.invoke(IPC_CHANNELS.discover.getFeaturedFeed),
    listSearchHistory: () =>
      ipcRenderer.invoke(IPC_CHANNELS.discover.listSearchHistory),
    addSearchHistory: (query) =>
      ipcRenderer.invoke(IPC_CHANNELS.discover.addSearchHistory, query),
    clearSearchHistory: () =>
      ipcRenderer.invoke(IPC_CHANNELS.discover.clearSearchHistory),
  },
  tasks: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.tasks.list),
    installGame: (params) =>
      ipcRenderer.invoke(IPC_CHANNELS.tasks.installGame, params),
    batchInstallGames: (params) =>
      ipcRenderer.invoke(IPC_CHANNELS.tasks.batchInstallGames, params),
    retry: (taskId) => ipcRenderer.invoke(IPC_CHANNELS.tasks.retry, taskId),
    retryFallback: (taskId) =>
      ipcRenderer.invoke(IPC_CHANNELS.tasks.retryFallback, taskId),
    clearFinished: () => ipcRenderer.invoke(IPC_CHANNELS.tasks.clearFinished),
  },
  packages: {
    inspectLocal: (filePath) =>
      ipcRenderer.invoke(IPC_CHANNELS.packages.inspectLocal, filePath),
    importLocal: (filePath) =>
      ipcRenderer.invoke(IPC_CHANNELS.packages.importLocal, filePath),
    exportGame: (appId, outputPath) =>
      ipcRenderer.invoke(IPC_CHANNELS.packages.exportGame, appId, outputPath),
    batchExportGames: (appIds, outputDir) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.packages.batchExportGames,
        appIds,
        outputDir,
      ),
  },
  sources: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.sources.list),
    getHealth: () => ipcRenderer.invoke(IPC_CHANNELS.sources.getHealth),
    autoSortByHealth: () =>
      ipcRenderer.invoke(IPC_CHANNELS.sources.autoSortByHealth),
    add: (params) => ipcRenderer.invoke(IPC_CHANNELS.sources.add, params),
    update: (params) => ipcRenderer.invoke(IPC_CHANNELS.sources.update, params),
    remove: (sourceId) =>
      ipcRenderer.invoke(IPC_CHANNELS.sources.remove, sourceId),
    toggle: (sourceId, enabled) =>
      ipcRenderer.invoke(IPC_CHANNELS.sources.toggle, sourceId, enabled),
    move: (sourceId, delta) =>
      ipcRenderer.invoke(IPC_CHANNELS.sources.move, sourceId, delta),
    reorder: (sourceIds) =>
      ipcRenderer.invoke(IPC_CHANNELS.sources.reorder, sourceIds),
    ping: (sourceId) => ipcRenderer.invoke(IPC_CHANNELS.sources.ping, sourceId),
    pingAll: () => ipcRenderer.invoke(IPC_CHANNELS.sources.pingAll),
    resetDefaults: () => ipcRenderer.invoke(IPC_CHANNELS.sources.resetDefaults),
  },
  backends: {
    list: () => ipcRenderer.invoke(IPC_CHANNELS.backends.list),
    getSteamEnvironment: () =>
      ipcRenderer.invoke(IPC_CHANNELS.backends.getSteamEnvironment),
    redetectSteam: () =>
      ipcRenderer.invoke(IPC_CHANNELS.backends.redetectSteam),
    activate: (backendId: BackendId) =>
      ipcRenderer.invoke(IPC_CHANNELS.backends.activate, backendId),
    restartSteam: () => ipcRenderer.invoke(IPC_CHANNELS.backends.restartSteam),
    checkUpdate: (backendId: BackendId, forceRefresh = false) =>
      ipcRenderer.invoke(
        IPC_CHANNELS.backends.checkUpdate,
        backendId,
        forceRefresh,
      ),
    checkAllUpdates: () =>
      ipcRenderer.invoke(IPC_CHANNELS.backends.checkAllUpdates),
    installOrUpdate: (backendId: BackendId) =>
      ipcRenderer.invoke(IPC_CHANNELS.backends.installOrUpdate, backendId),
  },
  settings: {
    get: () => ipcRenderer.invoke(IPC_CHANNELS.settings.get),
    save: (patch: SettingsPatch) =>
      ipcRenderer.invoke(IPC_CHANNELS.settings.save, patch),
    getHealthReport: () =>
      ipcRenderer.invoke(IPC_CHANNELS.settings.getHealthReport),
  },
  system: {
    openDialog: (options?: OpenDialogOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.system.openDialog, options),
    saveDialog: (options?: SaveDialogOptions) =>
      ipcRenderer.invoke(IPC_CHANNELS.system.saveDialog, options),
    openExternalUrl: (url: string) =>
      ipcRenderer.invoke(IPC_CHANNELS.system.openExternalUrl, url),
    getAccentColor: () =>
      ipcRenderer.invoke(IPC_CHANNELS.system.getAccentColor),
    getPathForFile: (file: File) => webUtils.getPathForFile(file),
  },
  events: {
    onTaskUpdated: (handler) =>
      bindEvent<TaskItem>(IPC_CHANNELS.events.taskUpdated, handler),
    onTasksCleared: (handler) =>
      bindEvent<TaskItem[]>(IPC_CHANNELS.events.tasksCleared, handler),
    onLibraryUpdated: (handler) =>
      bindEvent<void>(IPC_CHANNELS.events.libraryUpdated, () => handler()),
    onAccentColorChanged: (handler) =>
      bindEvent<string | null>(IPC_CHANNELS.events.accentColorChanged, handler),
    onMemoryTrim: (handler) =>
      bindEvent<void>(IPC_CHANNELS.events.memoryTrim, () => handler()),
  },
};

contextBridge.exposeInMainWorld("api", api);
