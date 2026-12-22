import { createLimiter } from "@shared/main/concurrency.ts";
import { AppError, formatError } from "@shared/main/error.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import { type HttpClientPool, hedgeRace } from "@shared/main/net.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
  SourceHealth,
} from "@shared/types/index.ts";
import {
  isDepotHydrator,
  isDepotKeysDbSource,
} from "../shared/sourceClassify.ts";
import { fetchViaDepotKeysDb } from "./depotKeys.ts";
import {
  fetchDepotManifestBytes,
  fetchGithubRepo,
  fetchHttpApi,
  pingGithubRepo,
  pingHttpApi,
} from "./httpApi.ts";
import type { SourcesRepo } from "./repo.ts";

export const HEDGE_DELAY_MS = 150;
export const MAX_CONCURRENT_RACERS = 3;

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
        (source) => source.enabled && !isDepotHydrator(source),
      );

  if (explicitSourceId && candidates.some(isDepotHydrator)) {
    throw AppError.source(
      "该源为按 Depot 补全 .manifest 的辅助 API，请使用 Auto 或选择其他主清单源",
    );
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

  const bundle = await raceCandidates(
    ordered,
    (source, signal) =>
      source.kind === "git_hub_repo"
        ? fetchGithubRepo(http, source, config, appId, signal)
        : isDepotKeysDbSource(source)
          ? fetchViaDepotKeysDb(http, repo, source, config, appId, signal)
          : fetchHttpApi(http, config, source, appId, signal),
    {
      maxConcurrent: explicitSourceId ? 1 : MAX_CONCURRENT_RACERS,
      onLaunch: (candidate) => {
        const name =
          ordered.find((source) => source.id === candidate.id)?.name ??
          candidate.id;
        onProgress(`正在并发尝试清单源: ${name}`);
      },
      onOutcome: (sourceId, ok, elapsedMs) =>
        repo.recordSourceOutcome(sourceId, ok, elapsedMs),
    },
  );

  const hydrators = config.sources
    .filter((source) => source.enabled && isDepotHydrator(source))
    .sort((a, b) => a.priority - b.priority);
  const missingManifests = bundle.depots.filter(
    (depot) => depot.manifest_id && !depot.manifest_bytes,
  );

  if (hydrators.length && missingManifests.length) {
    onProgress("正在通过 Depot API 补全缺失的 .manifest 文件...");
    const limit = createLimiter(4);
    await Promise.all(
      missingManifests.map((depot) =>
        limit(async () => {
          if (!depot.manifest_id) return;
          for (const hydrator of hydrators) {
            try {
              depot.manifest_bytes = await fetchDepotManifestBytes(
                http,
                config,
                hydrator,
                depot.depot_id,
                depot.manifest_id,
              );
              depot.manifest_filename = `${depot.depot_id}_${depot.manifest_id}.manifest`;
              break;
            } catch {
              // Try next hydrator if current depot manifest is unavailable
            }
          }
        }),
      ),
    );
  }

  return bundle;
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
