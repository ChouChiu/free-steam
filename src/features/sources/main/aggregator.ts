import type { AppDatabase } from "@shared/main/db.ts";
import { AppError } from "@shared/main/error.ts";
import type { ManifestBundle } from "@shared/main/manifest.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
  SourceHealth,
} from "@shared/types/index.ts";
import pLimit from "p-limit";
import { fetchViaDepotKeysDb, isDepotKeysDbSource } from "./depotKeys.ts";
import { fetchGithubRepo, pingGithubRepo } from "./githubRepo.ts";
import {
  fetchDepotManifestBytes,
  fetchHttpApi,
  isDepotHydrator,
  pingHttpApi,
} from "./httpApi/index.ts";

const HYDRATE_CONCURRENCY = 4;
export const HEDGE_DELAY_MS = 200;
export const MAX_CONCURRENT_RACERS = 3;

export interface RaceOptions {
  hedgeDelayMs?: number;
  maxConcurrent?: number;
  onOutcome?: (id: string, ok: boolean, latencyMs: number) => void;
  onLaunch?: (candidate: { id: string }) => void;
}

/**
 * Tiered hedged concurrent racer: launches candidate #0 immediately, then
 * hedges additional candidates every `hedgeDelayMs` up to `maxConcurrent`.
 * Resolves on the first valid winner and aborts all losing in-flight requests.
 */
export async function raceCandidates<T extends { id: string }, R>(
  candidates: T[],
  attempt: (candidate: T, signal: AbortSignal) => Promise<R>,
  options: RaceOptions = {},
): Promise<R> {
  if (candidates.length === 0) {
    throw AppError.source("没有可用的启用清单源");
  }
  const hedgeDelayMs = options.hedgeDelayMs ?? HEDGE_DELAY_MS;
  const maxConcurrent = Math.max(
    1,
    options.maxConcurrent ?? MAX_CONCURRENT_RACERS,
  );
  const controller = new AbortController();

  return new Promise<R>((resolve, reject) => {
    let nextIdx = 0;
    let inFlight = 0;
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const errors: string[] = [];

    const clearTimer = () => {
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
    };

    const scheduleNext = () => {
      if (
        settled ||
        nextIdx >= candidates.length ||
        inFlight >= maxConcurrent
      ) {
        return;
      }
      clearTimer();
      timer = setTimeout(launchNext, hedgeDelayMs);
    };

    const launchNext = () => {
      if (
        settled ||
        nextIdx >= candidates.length ||
        inFlight >= maxConcurrent
      ) {
        return;
      }
      const candidate = candidates[nextIdx++];
      inFlight += 1;
      options.onLaunch?.(candidate);
      const startedAt = performance.now();

      if (inFlight < maxConcurrent && nextIdx < candidates.length) {
        scheduleNext();
      }

      attempt(candidate, controller.signal)
        .then((result) => {
          inFlight -= 1;
          if (settled) return;
          settled = true;
          clearTimer();
          options.onOutcome?.(
            candidate.id,
            true,
            performance.now() - startedAt,
          );
          controller.abort();
          resolve(result);
        })
        .catch((err) => {
          inFlight -= 1;
          if (settled) return;
          const elapsed = performance.now() - startedAt;
          if (!controller.signal.aborted) {
            options.onOutcome?.(candidate.id, false, elapsed);
          }
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${candidate.id}: ${msg}`);

          if (nextIdx < candidates.length && inFlight < maxConcurrent) {
            clearTimer();
            launchNext();
          } else if (nextIdx >= candidates.length && inFlight === 0) {
            settled = true;
            clearTimer();
            reject(
              AppError.source(`所有清单源均未能获取:\n${errors.join("\n")}`),
            );
          }
        });
    };

    launchNext();
  });
}

function orderByCircuitAndPriority(
  candidates: SourceConfig[],
  healthMap: Map<string, SourceHealth>,
  nowMs: number,
): SourceConfig[] {
  const healthy: SourceConfig[] = [];
  const openCircuit: SourceConfig[] = [];
  for (const src of candidates) {
    const h = healthMap.get(src.id);
    if (h && h.circuit_open_until > nowMs) {
      openCircuit.push(src);
    } else {
      healthy.push(src);
    }
  }
  const byPrio = (a: SourceConfig, b: SourceConfig) => a.priority - b.priority;
  healthy.sort(byPrio);
  openCircuit.sort(byPrio);
  return [...healthy, ...openCircuit];
}

export async function fetchManifestBundle(
  http: HttpClientPool,
  db: AppDatabase,
  cfg: AppConfig,
  appId: number,
  preferredSourceId: string | null,
  onStatus: (message: string) => void,
): Promise<ManifestBundle> {
  const explicitTarget =
    preferredSourceId && preferredSourceId !== "auto"
      ? preferredSourceId
      : null;

  let candidates: SourceConfig[];
  if (explicitTarget) {
    candidates = cfg.sources.filter((s) => s.id === explicitTarget);
    if (candidates.some((s) => isDepotHydrator(s))) {
      throw AppError.source(
        "该源为按 Depot 补全 .manifest 的辅助 API，请使用 Auto 或选择其他主清单源",
      );
    }
  } else {
    candidates = cfg.sources.filter((s) => s.enabled && !isDepotHydrator(s));
  }

  if (candidates.length === 0) {
    throw AppError.source("没有可用的启用清单源");
  }

  const healthMap = new Map(db.listSourceHealth().map((h) => [h.source_id, h]));
  const ordered = explicitTarget
    ? candidates
    : orderByCircuitAndPriority(candidates, healthMap, Date.now());

  const bundle = await raceCandidates(
    ordered,
    (src, signal) => {
      if (src.kind === "git_hub_repo") {
        return fetchGithubRepo(http, src, cfg, appId, signal);
      }
      if (isDepotKeysDbSource(src)) {
        return fetchViaDepotKeysDb(http, db, src, cfg, appId, signal);
      }
      return fetchHttpApi(http, cfg, src, appId, signal);
    },
    {
      hedgeDelayMs: HEDGE_DELAY_MS,
      maxConcurrent: explicitTarget ? 1 : MAX_CONCURRENT_RACERS,
      onLaunch: (src) => {
        const name = ordered.find((s) => s.id === src.id)?.name ?? src.id;
        onStatus(`正在并发尝试清单源: ${name}`);
      },
      onOutcome: (id, ok, latencyMs) => {
        db.recordSourceOutcome(id, ok, latencyMs);
      },
    },
  );

  const hydrators = cfg.sources
    .filter((s) => s.enabled && isDepotHydrator(s))
    .sort((a, b) => a.priority - b.priority);

  const missingDepots = bundle.depots.filter(
    (d) => d.manifest_id && !d.manifest_bytes,
  );
  if (hydrators.length > 0 && missingDepots.length > 0) {
    onStatus("正在通过 Depot API 补全缺失的 .manifest 文件...");
    const limit = pLimit(HYDRATE_CONCURRENCY);
    await Promise.all(
      missingDepots.map((depot) =>
        limit(async () => {
          const manifestId = depot.manifest_id;
          if (!manifestId) return;
          for (const hydrator of hydrators) {
            try {
              const bytes = await fetchDepotManifestBytes(
                http,
                cfg,
                hydrator,
                depot.depot_id,
                manifestId,
              );
              depot.manifest_filename = `${depot.depot_id}_${manifestId}.manifest`;
              depot.manifest_bytes = bytes;
              break;
            } catch {
              // Try next hydrator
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
  db: AppDatabase,
  src: SourceConfig,
  cfg: AppConfig,
): Promise<ProbeResult> {
  const result =
    src.kind === "git_hub_repo"
      ? await pingGithubRepo(http, src, cfg)
      : await pingHttpApi(http, src, cfg);
  db.recordSourceOutcome(src.id, result.ok, result.latency_ms);
  return result;
}
