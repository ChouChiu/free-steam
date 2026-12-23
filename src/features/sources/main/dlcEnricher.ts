import type { DepotManifest, ManifestBundle } from "@shared/main/manifest.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { SteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { resolveAppAccessTokens } from "./appAccessTokens.ts";
import { resolveKeysFromPools } from "./keyPool.ts";
import { extractPublicDepotsWithDlc } from "./publicDepots.ts";
import type { SourcesRepo } from "./repo.ts";

export { buildDlcCompletionBundle } from "./dlcCompletion.ts";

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
