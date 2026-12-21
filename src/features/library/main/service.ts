import type { AppDatabase } from "@shared/main/db.ts";
import { steamHeaderUrl } from "@shared/steam/urls.ts";
import type {
  AppConfig,
  LibraryItem,
  SteamEnvironment,
} from "@shared/types/index.ts";

const NAME_COLLATOR = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});

export interface InstalledGameSummary {
  app_id: number;
  depot_count: number;
  manifest_count: number;
  dlc_ids: number[];
}

export async function scanLibrary(
  listInstalled: (
    env: SteamEnvironment,
    cfg: AppConfig,
  ) => Promise<InstalledGameSummary[]>,
  env: SteamEnvironment,
  cfg: AppConfig,
  db: AppDatabase,
): Promise<LibraryItem[]> {
  const installed = await listInstalled(env, cfg);
  if (installed.length === 0) return [];

  const appIds = installed.map((g) => g.app_id);
  const metaMap = db.getMetadataBatch(appIds);
  const sourceMap = db.getInstallSourcesForBackend(cfg.active_backend);

  const items: LibraryItem[] = installed.map((g) => {
    const meta = metaMap.get(g.app_id);
    return {
      app_id: g.app_id,
      name: meta?.name ?? `App ${g.app_id}`,
      header_url: meta?.header_url ?? steamHeaderUrl(g.app_id),
      short_description: meta?.short_description ?? "",
      release_date: meta?.release_date ?? "",
      depot_count: g.depot_count,
      manifest_count: g.manifest_count,
      installed_dlc_ids: g.dlc_ids,
      known_dlcs: meta?.dlcs ?? [],
      source_id: sourceMap.get(g.app_id) ?? "",
    };
  });

  items.sort((a, b) => NAME_COLLATOR.compare(a.name, b.name));
  return items;
}
