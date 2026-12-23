import { createLimiter } from "@shared/main/concurrency.ts";
import { AppError } from "@shared/main/error.ts";
import {
  type ManifestBundle,
  mergeMissingManifestData,
} from "@shared/main/manifest.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import {
  isHydratorSource,
  resolveSourceAdapter,
} from "../shared/sourceClassify.ts";
import { fetchViaDepotKeysDb } from "./depotKeys.ts";
import {
  fetchDepotManifestBytes,
  fetchGithubRepo,
  fetchHttpApi,
} from "./httpApi.ts";
import type { SourcesRepo } from "./repo.ts";
import { fetchManifestViaSteamCdn } from "./steamCdn.ts";
import { fetchViaKeyLua } from "./steamLua.ts";
import { fetchViaDepotIndex } from "./steamRun.ts";

export function fetchPrimaryBundle(
  http: HttpClientPool,
  repo: SourcesRepo,
  config: AppConfig,
  source: SourceConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const adapter = resolveSourceAdapter(source);
  if (adapter === "key_db") {
    return fetchViaDepotKeysDb(http, repo, source, config, appId, signal);
  }
  if (adapter === "key_lua") {
    return fetchViaKeyLua(http, source, config, appId, signal);
  }
  if (adapter === "depot_index") {
    return fetchViaDepotIndex(http, repo, source, config, appId, signal);
  }
  if (source.kind === "git_hub_repo") {
    return fetchGithubRepo(http, source, config, appId, signal);
  }
  return fetchHttpApi(http, config, source, appId, signal);
}

export async function hydrateMissingManifests(
  http: HttpClientPool,
  repo: SourcesRepo,
  config: AppConfig,
  bundle: ManifestBundle,
  onProgress?: (message: string) => void,
): Promise<void> {
  const hydrators = config.sources
    .filter((source) => source.enabled && isHydratorSource(source))
    .sort((a, b) => {
      const rankA = resolveSourceAdapter(a) === "steam_cdn" ? 0 : 1;
      const rankB = resolveSourceAdapter(b) === "steam_cdn" ? 0 : 1;
      return rankA - rankB || a.priority - b.priority;
    });
  const missingManifests = bundle.depots.filter(
    (depot) => depot.manifest_id && !depot.manifest_bytes,
  );

  if (hydrators.length && missingManifests.length) {
    onProgress?.("正在通过辅助源补全缺失的 .manifest 文件...");
    const limit = createLimiter(4);
    await Promise.all(
      missingManifests.map((depot) =>
        limit(async () => {
          if (!depot.manifest_id) return;
          for (const hydrator of hydrators) {
            const startedAt = performance.now();
            const adapter = resolveSourceAdapter(hydrator);
            try {
              const bytes =
                adapter === "steam_cdn"
                  ? await fetchManifestViaSteamCdn(
                      http,
                      config,
                      hydrator,
                      bundle.app_id,
                      depot.depot_id,
                      depot.manifest_id,
                    )
                  : await fetchDepotManifestBytes(
                      http,
                      config,
                      hydrator,
                      depot.depot_id,
                      depot.manifest_id,
                    );
              if (!bytes.byteLength) {
                throw AppError.source(
                  `[${hydrator.name}] Empty manifest payload`,
                );
              }
              depot.manifest_bytes = bytes;
              depot.manifest_filename = `${depot.depot_id}_${depot.manifest_id}.manifest`;
              repo.recordSourceOutcome(
                hydrator.id,
                true,
                performance.now() - startedAt,
              );
              break;
            } catch {
              repo.recordSourceOutcome(
                hydrator.id,
                false,
                performance.now() - startedAt,
              );
            }
          }
        }),
      ),
    );
  }

  const needsManifestBytes = () =>
    bundle.depots.some((depot) => !depot.manifest_bytes);
  if (!needsManifestBytes()) return;

  const completionSources = config.sources
    .filter(
      (source) =>
        source.enabled &&
        resolveSourceAdapter(source) === "bundle_archive" &&
        source.id !== bundle.source_id,
    )
    .sort((a, b) => a.priority - b.priority);
  for (const source of completionSources) {
    if (!needsManifestBytes()) break;
    onProgress?.(`正在通过 ${source.name} 补全缺失的 .manifest 文件...`);
    const startedAt = performance.now();
    try {
      const donor = await fetchPrimaryBundle(
        http,
        repo,
        config,
        source,
        bundle.app_id,
      );
      repo.recordSourceOutcome(source.id, true, performance.now() - startedAt);
      const changed = mergeMissingManifestData(bundle, donor);
      if (changed) {
        onProgress?.(`已由 ${source.name} 补全/追加 ${changed} 个 Depot 条目`);
      }
    } catch {
      repo.recordSourceOutcome(source.id, false, performance.now() - startedAt);
    }
  }
}
