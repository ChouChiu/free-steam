import { AppError } from "@shared/main/error.ts";
import {
  type ManifestBundle,
  mergeMissingManifestData,
} from "@shared/main/manifest.ts";
import { drainResponse, type HttpClientPool } from "@shared/main/net.ts";
import { fetchSteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { resolveAppAccessTokens } from "./appAccessTokens.ts";
import { resolveKeysFromPools } from "./keyPool.ts";
import { extractPublicDepotsWithDlc } from "./publicDepots.ts";
import type { SourcesRepo } from "./repo.ts";

async function fetchStoreDlcIdsFallback(
  http: HttpClientPool,
  config: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<number[]> {
  try {
    const response = await http.request(
      `https://store.steampowered.com/api/dlcforapp/?appid=${appId}&l=english&cc=US`,
      config,
      { signal, timeoutMs: 8_000 },
    );
    if (!response.ok) {
      await drainResponse(response);
      return [];
    }
    const list = ((await response.json()) as { dlc?: unknown })?.dlc;
    if (!Array.isArray(list)) return [];
    const ids: number[] = [];
    for (const item of list as { id?: unknown }[]) {
      const id =
        typeof item?.id === "number"
          ? Math.trunc(item.id)
          : typeof item?.id === "string" && /^\d+$/.test(item.id)
            ? Number(item.id)
            : 0;
      if (id > 0 && id !== appId) ids.push(id);
    }
    return [...new Set(ids)].sort((a, b) => a - b);
  } catch {
    return [];
  }
}

export async function buildDlcCompletionBundle(
  http: HttpClientPool,
  repo: SourcesRepo,
  config: AppConfig,
  appId: number,
  requestedDlcIds: number[] | null,
  hydrateManifests: (bundle: ManifestBundle) => Promise<void>,
  fetchFallbackBundle?: () => Promise<ManifestBundle | null>,
  onProgress?: (message: string) => void,
): Promise<ManifestBundle> {
  onProgress?.("正在查询 SteamCMD DLC 列表与独立 Depot...");
  const appInfo = await fetchSteamcmdAppInfo(http, config, appId, {
    useMirror: true,
  });

  const discoveredDlcIds = new Set<number>(requestedDlcIds ?? []);
  if (appInfo) {
    for (const dlcId of appInfo.dlc_ids) {
      if (!requestedDlcIds?.length) discoveredDlcIds.add(dlcId);
    }
  }
  if (!discoveredDlcIds.size) {
    const storeDlcs = await fetchStoreDlcIdsFallback(http, config, appId);
    for (const dlcId of storeDlcs) discoveredDlcIds.add(dlcId);
  }

  const targetDlcIds = [...discoveredDlcIds].sort((a, b) => a - b);
  if (!targetDlcIds.length) {
    throw AppError.source(`未找到 AppID ${appId} 的可补全 DLC`);
  }

  const targetDlcSet = new Set(targetDlcIds);
  const dlcDepotEntries = appInfo
    ? extractPublicDepotsWithDlc(appInfo.depots).filter(
        (entry) =>
          !entry.isShared &&
          entry.dlcAppId !== null &&
          targetDlcSet.has(entry.dlcAppId),
      )
    : [];

  const bundle: ManifestBundle = {
    app_id: appId,
    source_id: "dlc-enricher",
    depots: [],
    dlc_ids: targetDlcIds,
    tokens: [],
  };

  if (dlcDepotEntries.length) {
    onProgress?.(
      `发现 ${dlcDepotEntries.length} 个 DLC 独立 Depot，正在查找解密密钥...`,
    );
    const keys = await resolveKeysFromPools(
      http,
      repo,
      config,
      dlcDepotEntries.map((entry) => entry.depotId),
      appId,
    );
    for (const entry of dlcDepotEntries) {
      const key = keys.get(entry.depotId) ?? null;
      if (key || entry.manifestId) {
        bundle.depots.push({
          depot_id: entry.depotId,
          manifest_id: entry.manifestId,
          decryption_key: key,
          manifest_filename: null,
          manifest_bytes: null,
        });
      }
    }
  }

  const hasMissingKeys = bundle.depots.some((depot) => !depot.decryption_key);
  if (fetchFallbackBundle && (hasMissingKeys || !appInfo)) {
    const donor = await fetchFallbackBundle().catch(() => null);
    if (donor) {
      const allowedDepotIds = new Set(bundle.depots.map((d) => d.depot_id));
      const filteredDonor: ManifestBundle = {
        ...donor,
        depots: allowedDepotIds.size
          ? donor.depots.filter((d) => allowedDepotIds.has(d.depot_id))
          : [],
        dlc_ids: requestedDlcIds?.length ? [] : donor.dlc_ids,
      };
      mergeMissingManifestData(bundle, filteredDonor);
    }
  }

  bundle.depots = bundle.depots.filter(
    (depot) => depot.decryption_key !== null || depot.manifest_bytes !== null,
  );

  try {
    bundle.tokens = await resolveAppAccessTokens(http, config, [
      appId,
      ...bundle.dlc_ids,
    ]);
  } catch {
    // Token enrichment is best-effort
  }

  if (
    bundle.depots.some((depot) => depot.manifest_id && !depot.manifest_bytes)
  ) {
    onProgress?.("正在下载 DLC 缺失的 .manifest 文件...");
    await hydrateManifests(bundle);
  }

  return bundle;
}
