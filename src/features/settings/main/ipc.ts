import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import { settingsPatchSchema } from "@shared/ipc/schemas.ts";
import type { AppDatabase } from "@shared/main/db.ts";
import type { AppConfig, SteamEnvironment } from "@shared/types/index.ts";
import { ipcMain } from "electron";
import { type BackendHealthLookup, buildHealthReport } from "./service.ts";

export interface SettingsIpcContext {
  db: AppDatabase;
  configRef: () => Readonly<AppConfig>;
  reloadConfig: () => Readonly<AppConfig>;
  steamEnv: () => SteamEnvironment;
  redetectSteam: () => SteamEnvironment;
  invalidateHttp: () => void;
  backendLookup: BackendHealthLookup;
}

export function registerSettingsIpc(ctx: SettingsIpcContext): void {
  ipcMain.handle(IPC_CHANNELS.settings.get, () => ctx.configRef());

  ipcMain.handle(IPC_CHANNELS.settings.save, (_event, rawPatch: unknown) => {
    const patch = settingsPatchSchema.parse(rawPatch);
    const prev = ctx.configRef();
    ctx.db.saveSettingsPatch(patch);
    const updated = ctx.reloadConfig();
    if (updated.proxy_url !== prev.proxy_url) {
      ctx.invalidateHttp();
    }
    if (updated.steam_path_override !== prev.steam_path_override) {
      ctx.redetectSteam();
    }
    return updated;
  });

  ipcMain.handle(IPC_CHANNELS.settings.getHealthReport, () =>
    buildHealthReport(ctx.steamEnv(), ctx.configRef(), ctx.backendLookup),
  );
}
