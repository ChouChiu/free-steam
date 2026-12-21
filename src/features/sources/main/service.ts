import crypto from "node:crypto";
import type { AppDatabase } from "@shared/main/db.ts";
import { AppError } from "@shared/main/error.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
  SourceHealth,
  SourceKind,
} from "@shared/types/index.ts";
import pLimit from "p-limit";
import { pingSource } from "./aggregator.ts";
import { getDefaultSources } from "./defaults.ts";
import { isDepotHydrator } from "./httpApi/index.ts";

const PING_CONCURRENCY = 6;

export interface SourceMutationInput {
  name: string;
  url: string;
  apiKey?: string | null;
  kind: SourceKind;
}

export function addSource(
  db: AppDatabase,
  params: SourceMutationInput,
): SourceConfig[] {
  const existing = db.listSources();
  const maxPrio = existing.reduce((max, s) => Math.max(max, s.priority), 0);
  return db.upsertSource(
    {
      id: `custom-${crypto.randomUUID().replace(/-/g, "")}`,
      name: params.name,
      kind: params.kind,
      enabled: true,
      priority: maxPrio + 10,
      repo_or_url: params.url,
      api_key: params.apiKey?.trim() || null,
      branch_template: params.kind === "git_hub_repo" ? "{appid}" : null,
    },
    false,
  );
}

export function updateSource(
  db: AppDatabase,
  sourceId: string,
  params: SourceMutationInput,
): SourceConfig[] {
  const src = db.listSources().find((s) => s.id === sourceId);
  if (!src) throw AppError.notFound("Source not found");
  return db.upsertSource(
    {
      ...src,
      name: params.name,
      repo_or_url: params.url,
      api_key: params.apiKey?.trim() || null,
      kind: params.kind,
      branch_template:
        params.kind === "git_hub_repo"
          ? (src.branch_template ?? "{appid}")
          : null,
    },
    !sourceId.startsWith("custom-"),
  );
}

/**
 * Ranks sources by composite health score: non-hydrators first, closed-circuit
 * ahead of open-circuit, higher success rate, and lower EWMA latency.
 */
export function autoSortSourcesByHealth(db: AppDatabase): SourceConfig[] {
  const sources = db.listSources();
  const healthMap = new Map<string, SourceHealth>(
    db.listSourceHealth().map((h) => [h.source_id, h]),
  );
  const now = Date.now();

  const score = (src: SourceConfig): [number, number, number] => {
    const isHyd = isDepotHydrator(src) ? 1 : 0;
    const h = healthMap.get(src.id);
    if (!h) return [isHyd, 1, src.priority];
    if (h.circuit_open_until > now) return [isHyd, 2, h.ewma_ms || 99_999];
    const total = h.success_count + h.fail_count;
    const successRate = total > 0 ? h.success_count / total : 0.5;
    const penalty = (1 - successRate) * 3000;
    return [isHyd, 0, Math.round((h.ewma_ms || 1500) + penalty)];
  };

  const ordered = [...sources].sort((a, b) => {
    const sa = score(a);
    const sb = score(b);
    for (let i = 0; i < sa.length; i++) {
      if (sa[i] !== sb[i]) return sa[i] - sb[i];
    }
    return a.priority - b.priority;
  });

  return db.reorderSources(ordered.map((s) => s.id));
}

export function resetDefaultSources(db: AppDatabase): SourceConfig[] {
  return db.resetBuiltinSources(getDefaultSources());
}

export async function pingOneSource(
  http: HttpClientPool,
  db: AppDatabase,
  cfg: Readonly<AppConfig>,
  sourceId: string,
): Promise<ProbeResult> {
  const src = cfg.sources.find((s) => s.id === sourceId);
  if (!src) throw AppError.notFound("Source not found");
  return pingSource(http, db, src, cfg as AppConfig);
}

export async function pingAllSources(
  http: HttpClientPool,
  db: AppDatabase,
  cfg: Readonly<AppConfig>,
): Promise<ProbeResult[]> {
  const limit = pLimit(PING_CONCURRENCY);
  return Promise.all(
    cfg.sources.map((src) =>
      limit(() => pingSource(http, db, src, cfg as AppConfig)),
    ),
  );
}
