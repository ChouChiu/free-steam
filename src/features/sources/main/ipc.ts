import crypto from "node:crypto";
import { IPC_CHANNELS } from "@shared/ipc/channels.ts";
import {
  addSourceParamsSchema,
  moveSourceDeltaSchema,
  reorderSourcesSchema,
  sourceIdSchema,
  updateSourceParamsSchema,
} from "@shared/ipc/schemas.ts";
import { createLimiter } from "@shared/main/concurrency.ts";
import { AppError } from "@shared/main/error.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import { ipcMain } from "electron";
import { resolveSourceAdapter } from "../shared/sourceClassify.ts";
import { pingSource } from "./aggregator.ts";
import { DEFAULT_SOURCES_REVISION, getDefaultSourceSeeds } from "./defaults.ts";
import { resolveSourceProbeUrl } from "./httpApi.ts";
import type { SourcesRepo } from "./repo.ts";

function autoSortSourcesByHealth(repo: SourcesRepo): SourceConfig[] {
  const healthById = new Map(
    repo.listSourceHealth().map((entry) => [entry.source_id, entry]),
  );
  const now = Date.now();

  const scoreSource = (source: SourceConfig): [number, number, number] => {
    const adapter = resolveSourceAdapter(source);
    const hydratorTier =
      adapter === "steam_cdn" ? 1 : adapter === "hydrator" ? 2 : 0;
    const health = healthById.get(source.id);
    if (!health) return [hydratorTier, 1, source.priority];
    if (health.circuit_open_until > now) {
      return [hydratorTier, 2, health.ewma_ms || 99_999];
    }
    const attempts = health.success_count + health.fail_count;
    const successRate = attempts > 0 ? health.success_count / attempts : 0.5;
    const effectiveMs = Math.round(
      (health.ewma_ms || 1500) + (1 - successRate) * 3000,
    );
    return [hydratorTier, 0, effectiveMs];
  };

  const sorted = repo.listSources().sort((a, b) => {
    const scoreA = scoreSource(a);
    const scoreB = scoreSource(b);
    return (
      scoreA[0] - scoreB[0] ||
      scoreA[1] - scoreB[1] ||
      scoreA[2] - scoreB[2] ||
      a.priority - b.priority
    );
  });

  return repo.reorderSources(sorted.map((source) => source.id));
}

export interface SourcesIpcDeps {
  http: HttpClientPool;
  sourcesRepo: SourcesRepo;
  configRef: () => Readonly<AppConfig>;
  reloadConfig: () => Readonly<AppConfig>;
}

export function registerSourcesIpc(deps: SourcesIpcDeps): void {
  const channels = IPC_CHANNELS.sources;
  const syncAndReturn = (sources: SourceConfig[]) => {
    deps.reloadConfig();
    return sources;
  };

  ipcMain.handle(channels.list, () => deps.sourcesRepo.listSources());
  ipcMain.handle(channels.getHealth, () => deps.sourcesRepo.listSourceHealth());
  ipcMain.handle(channels.autoSortByHealth, () =>
    syncAndReturn(autoSortSourcesByHealth(deps.sourcesRepo)),
  );
  ipcMain.handle(channels.add, (_event, rawParams: unknown) => {
    const params = addSourceParamsSchema.parse(rawParams);
    const maxPriority = deps.sourcesRepo
      .listSources()
      .reduce((max, source) => Math.max(max, source.priority), 0);
    return syncAndReturn(
      deps.sourcesRepo.upsertSource(
        {
          id: `custom-${crypto.randomUUID().replace(/-/g, "")}`,
          name: params.name,
          kind: params.kind,
          enabled: true,
          priority: maxPriority + 10,
          repo_or_url: params.url,
          api_key: params.apiKey?.trim() || null,
          branch_template: params.kind === "git_hub_repo" ? "{appid}" : null,
          headers: params.headers ?? {},
          adapter: "auto",
          index_url: null,
        },
        false,
      ),
    );
  });
  ipcMain.handle(channels.update, (_event, rawParams: unknown) => {
    const params = updateSourceParamsSchema.parse(rawParams);
    const existing = deps.sourcesRepo
      .listSources()
      .find((source) => source.id === params.sourceId);
    if (!existing) throw AppError.notFound("Source not found");
    return syncAndReturn(
      deps.sourcesRepo.upsertSource(
        {
          ...existing,
          name: params.name,
          repo_or_url: params.url,
          api_key: params.apiKey?.trim() || null,
          kind: params.kind,
          headers: params.headers ?? existing.headers,
          branch_template:
            params.kind === "git_hub_repo"
              ? (existing.branch_template ?? "{appid}")
              : null,
        },
        !params.sourceId.startsWith("custom-"),
      ),
    );
  });
  ipcMain.handle(channels.remove, (_event, rawSourceId: unknown) =>
    syncAndReturn(
      deps.sourcesRepo.removeSource(sourceIdSchema.parse(rawSourceId)),
    ),
  );
  ipcMain.handle(
    channels.toggle,
    (_event, rawSourceId: unknown, rawEnabled: unknown) =>
      syncAndReturn(
        deps.sourcesRepo.toggleSource(
          sourceIdSchema.parse(rawSourceId),
          Boolean(rawEnabled),
        ),
      ),
  );
  ipcMain.handle(
    channels.move,
    (_event, rawSourceId: unknown, rawDelta: unknown) =>
      syncAndReturn(
        deps.sourcesRepo.moveSource(
          sourceIdSchema.parse(rawSourceId),
          moveSourceDeltaSchema.parse(rawDelta),
        ),
      ),
  );
  ipcMain.handle(channels.reorder, (_event, rawIds: unknown) =>
    syncAndReturn(
      deps.sourcesRepo.reorderSources(reorderSourcesSchema.parse(rawIds)),
    ),
  );
  ipcMain.handle(channels.ping, (_event, rawSourceId: unknown) => {
    const sourceId = sourceIdSchema.parse(rawSourceId);
    const config = deps.configRef();
    const source = config.sources.find((entry) => entry.id === sourceId);
    if (!source) throw AppError.notFound("Source not found");
    return pingSource(deps.http, deps.sourcesRepo, source, config as AppConfig);
  });
  ipcMain.handle(channels.pingAll, async () => {
    const config = deps.configRef() as AppConfig;
    await deps.http.warmOrigins(
      config.sources.map((source) => resolveSourceProbeUrl(source, config)),
      config,
    );
    const limit = createLimiter(6);
    return Promise.all(
      config.sources.map((source) =>
        limit(() => pingSource(deps.http, deps.sourcesRepo, source, config)),
      ),
    );
  });
  ipcMain.handle(channels.resetDefaults, () =>
    syncAndReturn(
      deps.sourcesRepo.resetBuiltinSources(
        getDefaultSourceSeeds(),
        DEFAULT_SOURCES_REVISION,
      ),
    ),
  );
}
