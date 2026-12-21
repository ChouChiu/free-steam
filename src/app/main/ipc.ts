import { registerBackendsIpc } from "@features/backends/main/index.ts";
import { registerDiscoverIpc } from "@features/discover/main/index.ts";
import { registerLibraryIpc } from "@features/library/main/index.ts";
import { registerPackagesIpc } from "@features/packages/main/index.ts";
import { registerSettingsIpc } from "@features/settings/main/index.ts";
import { registerSystemIpc } from "@features/shell/main/index.ts";
import { registerSourcesIpc } from "@features/sources/main/index.ts";
import { registerTasksIpc } from "@features/tasks/main/index.ts";
import type { BrowserWindow } from "electron";
import type { AppContainer } from "./container.ts";

export function registerAllIpc(
  container: AppContainer,
  getMainWindow: () => BrowserWindow | null,
): void {
  registerLibraryIpc(container.libraryCtx);
  registerDiscoverIpc(container.discoverCtx);
  registerTasksIpc(container.installerCtx);
  registerPackagesIpc(container.packagesCtx);
  registerSourcesIpc(container.sourcesCtx);
  registerBackendsIpc(container.backendsCtx);
  registerSettingsIpc(container.settingsCtx);
  registerSystemIpc(getMainWindow);
}
