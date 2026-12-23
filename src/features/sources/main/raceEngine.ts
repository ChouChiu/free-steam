import { AppError, formatError } from "@shared/main/error.ts";
import { hedgeRace } from "@shared/main/net.ts";
import type { SourceConfig, SourceHealth } from "@shared/types/index.ts";

export const HEDGE_DELAY_MS = 150;
export const MAX_CONCURRENT_RACERS = 4;
export const FUSION_TARGET_WINNERS = 2;
export const FUSION_EXTENDED_WINNERS = 3;
export const FUSION_GRACE_MS = 2500;

export function adaptiveSourceRank(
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
      if (inFlight >= maxConcurrent || hedgeTimer) return;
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
