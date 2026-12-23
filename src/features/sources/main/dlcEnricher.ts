import { AppError } from "@shared/main/error.ts";
import {
  type DepotManifest,
  type ManifestBundle,
  mergeMissingManifestData,
} from "@shared/main/manifest.ts";
import { drainResponse, type HttpClientPool } from "@shared/main/net.ts";
import {
  fetchSteamcmdAppInfo,
  type SteamcmdAppInfo,
} from "@shared/steam/steamcmd.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { resolveAppAccessTokens } from "./appAccessTokens.ts";
import { resolveKeysFromPools } from "./keyPool.ts";
import { extractPublicDepotsWithDlc } from "./publicDepots.ts";
import type { SourcesRepo } from "./repo.ts";

export interface EnrichBundleOptions {
  targetDlcIds?: number[] | null;
  signal?: AbortSignal;
  onProgress?: (message: string) => void;
}

export interface EnrichBundleStats {
  addedDlcIds: number;
  addedDepots: number;
  filledKeys: number;
  addedTokens: number;
}

export async function enrichBundleWithAppInfo(
  http: HttpClientPool,
  repo: SourcesRepo,
  config: AppConfig,
  bundle: ManifestBundle,
  appInfo: SteamcmdAppInfo | null,
  options: EnrichBundleOptions = {},
): Promise<EnrichBundleStats> {
  const stats: EnrichBundleStats = {
    addedDlcIds: 0,
    addedDepots: 0,
    filledKeys: 0,
    addedTokens: 0,
  };

  const targetDlcSet = options.targetDlcIds?.length
    ? new Set(options.targetDlcIds)
    : null;

  if (appInfo) {
    const existingDlcs = new Set(bundle.dlc_ids);
    const beforeDlcCount = existingDlcs.size;
    for (const dlcId of appInfo.dlc_ids) {
      if (!targetDlcSet || targetDlcSet.has(dlcId)) {
        existingDlcs.add(dlcId);
      }
    }
    if (existingDlcs.size > beforeDlcCount) {
      bundle.dlc_ids = [...existingDlcs].sort((a, b) => a - b);
      stats.addedDlcIds = existingDlcs.size - beforeDlcCount;
    }

    const byDepotId = new Map(
      bundle.depots.map((depot) => [depot.depot_id, depot]),
    );
    const publicEntries = extractPublicDepotsWithDlc(appInfo.depots).filter(
      (entry) => !entry.isShared,
    );

    const candidateDepotsToLookup: {
      depotId: number;
      manifestId: string | null;
      isNew: boolean;
    }[] = [];

    for (const entry of publicEntries) {
      if (
        entry.dlcAppId !== null &&
        targetDlcSet &&
        !targetDlcSet.has(entry.dlcAppId)
      ) {
        continue;
      }
      const existing = byDepotId.get(entry.depotId);
      if (existing) {
        if (!existing.manifest_id && entry.manifestId) {
          existing.manifest_id = entry.manifestId;
        }
        if (!existing.decryption_key) {
          candidateDepotsToLookup.push({
            depotId: entry.depotId,
            manifestId: existing.manifest_id,
            isNew: false,
          });
        }
      } else {
        candidateDepotsToLookup.push({
          depotId: entry.depotId,
          manifestId: entry.manifestId,
          isNew: true,
        });
      }
    }

    for (const depot of bundle.depots) {
      if (
        !depot.decryption_key &&
        !candidateDepotsToLookup.some((c) => c.depotId === depot.depot_id)
      ) {
        candidateDepotsToLookup.push({
          depotId: depot.depot_id,
          manifestId: depot.manifest_id,
          isNew: false,
        });
      }
    }

    if (candidateDepotsToLookup.length) {
      options.onProgress?.("正在从密钥库补全缺失的本体及 DLC Depot Key...");
      const resolvedKeys = await resolveKeysFromPools(
        http,
        repo,
        config,
        candidateDepotsToLookup.map((c) => c.depotId),
        bundle.app_id,
        options.signal,
      );

      for (const candidate of candidateDepotsToLookup) {
        const key = resolvedKeys.get(candidate.depotId);
        if (!key) continue;
        if (candidate.isNew) {
          const created: DepotManifest = {
            depot_id: candidate.depotId,
            manifest_id: candidate.manifestId,
            decryption_key: key,
            manifest_filename: null,
            manifest_bytes: null,
          };
          bundle.depots.push(created);
          byDepotId.set(created.depot_id, created);
          stats.addedDepots++;
        } else {
          const existing = byDepotId.get(candidate.depotId);
          if (existing && !existing.decryption_key) {
            existing.decryption_key = key;
            stats.filledKeys++;
          }
        }
      }
      if (stats.addedDepots > 0) {
        bundle.depots.sort((a, b) => a.depot_id - b.depot_id);
      }
    }
  } else {
    const missingKeyIds = bundle.depots
      .filter((depot) => !depot.decryption_key)
      .map((depot) => depot.depot_id);
    if (missingKeyIds.length) {
      const resolvedKeys = await resolveKeysFromPools(
        http,
        repo,
        config,
        missingKeyIds,
        bundle.app_id,
        options.signal,
      );
      for (const depot of bundle.depots) {
        const key = resolvedKeys.get(depot.depot_id);
        if (!depot.decryption_key && key) {
          depot.decryption_key = key;
          stats.filledKeys++;
        }
      }
    }
  }

  try {
    const existingTokenApps = new Set(bundle.tokens.map(([id]) => id));
    const tokenCandidates = [bundle.app_id, ...bundle.dlc_ids].filter(
      (id) => !existingTokenApps.has(id),
    );
    if (tokenCandidates.length) {
      const resolvedTokens = await resolveAppAccessTokens(
        http,
        config,
        tokenCandidates,
        options.signal,
      );
      for (const token of resolvedTokens) {
        if (!existingTokenApps.has(token[0])) {
          bundle.tokens.push(token);
          existingTokenApps.add(token[0]);
          stats.addedTokens++;
        }
      }
    }
  } catch {
    // Token enrichment is best-effort
  }

  return stats;
}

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

  // If any DLC depot still lacks a key (or SteamCMD had no depot entries),
  // optionally pull a donor bundle from fast primary sources to fill missing DLC depot keys.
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

  // Drop depots that still have neither key nor manifest bytes
  bundle.depots = bundle.depots.filter(
    (depot) => depot.decryption_key !== null || depot.manifest_bytes !== null,
  );

  // Attach App Access Tokens for base + DLCs
  try {
    const tokens = await resolveAppAccessTokens(http, config, [
      appId,
      ...bundle.dlc_ids,
    ]);
    bundle.tokens = tokens;
  } catch {
    // best-effort
  }

  if (
    bundle.depots.some((depot) => depot.manifest_id && !depot.manifest_bytes)
  ) {
    onProgress?.("正在下载 DLC 缺失的 .manifest 文件...");
    await hydrateManifests(bundle);
  }

  return bundle;
}
