import { AppError } from "@shared/main/error.ts";
import {
  type ManifestBundle,
  mergeManifestBundles,
} from "@shared/main/manifest.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import { fetchSteamcmdAppInfo } from "@shared/steam/steamcmd.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
} from "@shared/types/index.ts";
import { isHydratorSource } from "../shared/sourceClassify.ts";
import { buildDlcCompletionBundle } from "./dlcCompletion.ts";
import { enrichBundleWithAppInfo } from "./dlcEnricher.ts";
import { pingGithubRepo, pingHttpApi } from "./httpApi.ts";
import { fetchPrimaryBundle, hydrateMissingManifests } from "./hydrator.ts";
import {
  adaptiveSourceRank,
  FUSION_EXTENDED_WINNERS,
  FUSION_TARGET_WINNERS,
  fusionRaceCandidates,
  MAX_CONCURRENT_RACERS,
  raceCandidates,
} from "./raceEngine.ts";
import type { SourcesRepo } from "./repo.ts";

export { fusionRaceCandidates, raceCandidates };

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
