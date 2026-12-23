import { createLimiter } from "@shared/main/concurrency.ts";
import { AppError, formatError } from "@shared/main/error.ts";
import {
  type ManifestBundle,
  mergeManifestBundles,
  mergeMissingManifestData,
} from "@shared/main/manifest.ts";
import { type HttpClientPool, hedgeRace } from "@shared/main/net.ts";
import { fetchSteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
  SourceHealth,
} from "@shared/types/index.ts";
import {
  isHydratorSource,
  resolveSourceAdapter,
} from "../shared/sourceClassify.ts";
import { fetchViaDepotKeysDb } from "./depotKeys.ts";
import {
  buildDlcCompletionBundle,
  enrichBundleWithAppInfo,
} from "./dlcEnricher.ts";
import {
  fetchDepotManifestBytes,
  fetchGithubRepo,
  fetchHttpApi,
  pingGithubRepo,
  pingHttpApi,
} from "./httpApi.ts";
import type { SourcesRepo } from "./repo.ts";
import { fetchManifestViaSteamCdn } from "./steamCdn.ts";
import { fetchViaKeyLua } from "./steamLua.ts";
import { fetchViaDepotIndex } from "./steamRun.ts";

export const HEDGE_DELAY_MS = 150;
export const MAX_CONCURRENT_RACERS = 4;
export const FUSION_TARGET_WINNERS = 2;
export const FUSION_EXTENDED_WINNERS = 3;
export const FUSION_GRACE_MS = 2500;

function adaptiveSourceRank(
  source: SourceConfig,
  health: SourceHealth | undefined,
  now: number,
): [number, number] {
  if (health && health.circuit_open_until > now) {
    return [2, source.priority];
  }
  if (!health || health.success_count + health.fail_count === 0) {
    return [1, source.priority];
  }
  const total = health.success_count + health.fail_count;
  const failPenalty = (health.fail_count / total) * 2000;
  return [
    0,
    Math.round((health.ewma_ms || 800) + failPenalty + source.priority * 4),
  ];
}

export async function raceCandidates<T extends { id: string }, R>(
  candidates: T[],
  runCandidate: (candidate: T, signal: AbortSignal) => Promise<R>,
  options: {
    hedgeDelayMs?: number;
    maxConcurrent?: number;
    onOutcome?: (sourceId: string, ok: boolean, elapsedMs: number) => void;
    onLaunch?: (candidate: { id: string }) => void;
  } = {},
): Promise<R> {
  if (!candidates.length) throw AppError.source("没有可用的启用清单源");
  try {
    const winner = await hedgeRace(candidates, runCandidate, {
      hedgeDelayMs: options.hedgeDelayMs ?? HEDGE_DELAY_MS,
      maxConcurrent: options.maxConcurrent ?? MAX_CONCURRENT_RACERS,
      onLaunch: options.onLaunch,
      onSuccess: (candidate, _result, elapsedMs) =>
        options.onOutcome?.(candidate.id, true, elapsedMs),
      onFail: (candidate, _error, elapsedMs) =>
        options.onOutcome?.(candidate.id, false, elapsedMs),
    });
    return winner.result;
  } catch (errors) {
    const lines = Array.isArray(errors)
      ? (errors as { candidate: T; err: unknown }[]).map(
          ({ candidate, err }) => `${candidate.id}: ${formatError(err)}`,
        )
      : [formatError(errors)];
    throw AppError.source(`所有清单源均未能获取:\n${lines.join("\n")}`);
  }
}

export async function fusionRaceCandidates<T extends { id: string }, R>(
  candidates: T[],
  runCandidate: (candidate: T, signal: AbortSignal) => Promise<R>,
  options: {
    hedgeDelayMs?: number;
    maxConcurrent?: number;
    targetWinners?: (firstResult: R) => number;
    graceMs?: number;
    onOutcome?: (sourceId: string, ok: boolean, elapsedMs: number) => void;
    onLaunch?: (candidate: { id: string }) => void;
  } = {},
): Promise<R[]> {
  if (!candidates.length) throw AppError.source("没有可用的启用清单源");
  const hedgeDelayMs = options.hedgeDelayMs ?? HEDGE_DELAY_MS;
  const maxConcurrent = Math.max(
    1,
    Math.min(options.maxConcurrent ?? MAX_CONCURRENT_RACERS, candidates.length),
  );
  const graceMs = options.graceMs ?? FUSION_GRACE_MS;

  return new Promise<R[]>((resolve, reject) => {
    const winners: R[] = [];
    const errors: { candidate: T; err: unknown }[] = [];
    const controllers = new Map<T, AbortController>();
    let nextIndex = 0;
    let inFlight = 0;
    let settled = false;
    let desiredWinners = FUSION_TARGET_WINNERS;
    let hedgeTimer: ReturnType<typeof setTimeout> | null = null;
    let graceTimer: ReturnType<typeof setTimeout> | null = null;

    const cleanup = () => {
      if (hedgeTimer) {
        clearTimeout(hedgeTimer);
        hedgeTimer = null;
      }
      if (graceTimer) {
        clearTimeout(graceTimer);
        graceTimer = null;
      }
      for (const controller of controllers.values()) {
        controller.abort();
      }
      controllers.clear();
    };

    const finishSuccess = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(winners);
    };

    const finishIfExhausted = () => {
      if (settled) return;
      if (nextIndex >= candidates.length && inFlight === 0) {
        if (winners.length > 0) {
          finishSuccess();
        } else {
          settled = true;
          cleanup();
          const lines = errors.map(
            ({ candidate, err }) => `${candidate.id}: ${formatError(err)}`,
          );
          reject(AppError.source(`所有清单源均未能获取:\n${lines.join("\n")}`));
        }
      }
    };

    const scheduleNext = () => {
      if (settled || nextIndex >= candidates.length) return;
      if (inFlight >= maxConcurrent) return;
      if (hedgeTimer) return;
      hedgeTimer = setTimeout(() => {
        hedgeTimer = null;
        launchNext();
      }, hedgeDelayMs);
    };

    const launchNext = () => {
      if (settled || nextIndex >= candidates.length) return;
      if (inFlight >= maxConcurrent) return;
      const candidate = candidates[nextIndex++];
      const controller = new AbortController();
      controllers.set(candidate, controller);
      inFlight++;
      const startedAt = performance.now();
      options.onLaunch?.(candidate);

      if (nextIndex < candidates.length && inFlight < maxConcurrent) {
        scheduleNext();
      }

      runCandidate(candidate, controller.signal).then(
        (result) => {
          controllers.delete(candidate);
          inFlight--;
          if (settled) return;
          options.onOutcome?.(
            candidate.id,
            true,
            performance.now() - startedAt,
          );
          winners.push(result);
          if (winners.length === 1) {
            desiredWinners = Math.min(
              candidates.length,
              Math.max(
                1,
                options.targetWinners?.(result) ?? FUSION_TARGET_WINNERS,
              ),
            );
            if (desiredWinners <= 1) {
              finishSuccess();
              return;
            }
            graceTimer = setTimeout(() => {
              graceTimer = null;
              finishSuccess();
            }, graceMs);
          }
          if (winners.length >= desiredWinners) {
            finishSuccess();
            return;
          }
          launchNext();
          finishIfExhausted();
        },
        (err) => {
          controllers.delete(candidate);
          inFlight--;
          if (settled) return;
          options.onOutcome?.(
            candidate.id,
            false,
            performance.now() - startedAt,
          );
          errors.push({ candidate, err });
          if (hedgeTimer) {
            clearTimeout(hedgeTimer);
            hedgeTimer = null;
          }
          launchNext();
          finishIfExhausted();
        },
      );
    };

    launchNext();
  });
}

function fetchPrimaryBundle(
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
  if (needsManifestBytes()) {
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
        repo.recordSourceOutcome(
          source.id,
          true,
          performance.now() - startedAt,
        );
        const changed = mergeMissingManifestData(bundle, donor);
        if (changed) {
          onProgress?.(
            `已由 ${source.name} 补全/追加 ${changed} 个 Depot 条目`,
          );
        }
      } catch {
        repo.recordSourceOutcome(
          source.id,
          false,
          performance.now() - startedAt,
        );
      }
    }
  }
}

export async function fetchManifestBundle(
  http: HttpClientPool,
  repo: SourcesRepo,
  config: AppConfig,
  appId: number,
  preferredSourceId: string | null,
  onProgress: (message: string) => void,
): Promise<ManifestBundle> {
  const explicitSourceId =
    preferredSourceId && preferredSourceId !== "auto"
      ? preferredSourceId
      : null;
  const candidates = explicitSourceId
    ? config.sources.filter((source) => source.id === explicitSourceId)
    : config.sources.filter(
        (source) => source.enabled && !isHydratorSource(source),
      );

  if (explicitSourceId && candidates.some(isHydratorSource)) {
    throw AppError.source("该源为辅助补全源，请使用 Auto 或选择其他主清单源");
  }
  if (!candidates.length) throw AppError.source("没有可用的启用清单源");

  const healthById = new Map(
    repo.listSourceHealth().map((entry) => [entry.source_id, entry]),
  );
  const now = Date.now();
  const ordered = explicitSourceId
    ? candidates
    : [...candidates].sort((a, b) => {
        const [tierA, scoreA] = adaptiveSourceRank(
          a,
          healthById.get(a.id),
          now,
        );
        const [tierB, scoreB] = adaptiveSourceRank(
          b,
          healthById.get(b.id),
          now,
        );
        return tierA - tierB || scoreA - scoreB || a.priority - b.priority;
      });

  // Fetch SteamCMD AppInfo in parallel with primary source race so DLC/depot enrichment adds near-zero latency
  const appInfoPromise = fetchSteamcmdAppInfo(http, config, appId, {
    useMirror: true,
  }).catch(() => null);

  let bundle: ManifestBundle;
  if (explicitSourceId) {
    bundle = await raceCandidates(
      ordered,
      (source, signal) =>
        fetchPrimaryBundle(http, repo, config, source, appId, signal),
      {
        maxConcurrent: 1,
        onLaunch: (candidate) => {
          const name =
            ordered.find((source) => source.id === candidate.id)?.name ??
            candidate.id;
          onProgress(`正在请求指定清单源: ${name}`);
        },
        onOutcome: (sourceId, ok, elapsedMs) =>
          repo.recordSourceOutcome(sourceId, ok, elapsedMs),
      },
    );
  } else {
    const winners = await fusionRaceCandidates(
      ordered,
      (source, signal) =>
        fetchPrimaryBundle(http, repo, config, source, appId, signal),
      {
        maxConcurrent: MAX_CONCURRENT_RACERS,
        targetWinners: (first) => {
          const hasManifestBytes = first.depots.some((d) => d.manifest_bytes);
          const hasDlcs = first.dlc_ids.length > 0;
          return hasManifestBytes && hasDlcs
            ? FUSION_TARGET_WINNERS
            : FUSION_EXTENDED_WINNERS;
        },
        onLaunch: (candidate) => {
          const name =
            ordered.find((source) => source.id === candidate.id)?.name ??
            candidate.id;
          onProgress(`正在并发融合清单源: ${name}`);
        },
        onOutcome: (sourceId, ok, elapsedMs) =>
          repo.recordSourceOutcome(sourceId, ok, elapsedMs),
      },
    );
    bundle = mergeManifestBundles(winners);
    if (winners.length > 1) {
      onProgress(
        `已融合 ${winners.length} 个清单源（${bundle.depots.length} Depots / ${bundle.dlc_ids.length} DLCs）`,
      );
    }
  }

  const appInfo = await appInfoPromise;
  const enriched = await enrichBundleWithAppInfo(
    http,
    repo,
    config,
    bundle,
    appInfo,
    { onProgress },
  );
  if (enriched.addedDlcIds || enriched.addedDepots || enriched.filledKeys) {
    onProgress(
      `已补全 ${enriched.addedDlcIds} 个 DLC、${enriched.addedDepots} 个新 Depot、${enriched.filledKeys} 个密钥`,
    );
  }

  await hydrateMissingManifests(http, repo, config, bundle, onProgress);

  return bundle;
}

export async function fetchDlcCompletionBundle(
  http: HttpClientPool,
  repo: SourcesRepo,
  config: AppConfig,
  appId: number,
  requestedDlcIds: number[] | null,
  onProgress?: (message: string) => void,
): Promise<ManifestBundle> {
  const primarySources = config.sources
    .filter((source) => source.enabled && !isHydratorSource(source))
    .sort((a, b) => a.priority - b.priority);

  const fetchFallbackBundle = primarySources.length
    ? () =>
        raceCandidates(
          primarySources.slice(0, 4),
          (source, signal) =>
            fetchPrimaryBundle(http, repo, config, source, appId, signal),
          {
            maxConcurrent: 2,
            onOutcome: (sourceId, ok, elapsedMs) =>
              repo.recordSourceOutcome(sourceId, ok, elapsedMs),
          },
        )
    : undefined;

  return buildDlcCompletionBundle(
    http,
    repo,
    config,
    appId,
    requestedDlcIds,
    (bundle) => hydrateMissingManifests(http, repo, config, bundle, onProgress),
    fetchFallbackBundle,
    onProgress,
  );
}

export async function pingSource(
  http: HttpClientPool,
  repo: SourcesRepo,
  source: SourceConfig,
  config: AppConfig,
): Promise<ProbeResult> {
  const result =
    source.kind === "git_hub_repo"
      ? await pingGithubRepo(http, source, config)
      : await pingHttpApi(http, source, config);
  repo.recordSourceOutcome(source.id, result.ok, result.latency_ms);
  return result;
}
