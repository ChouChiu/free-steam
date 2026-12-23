import type {
  SourceAdapter,
  SourceConfig,
  SourceKind,
} from "@shared/types/index.ts";
import defaultSources from "./defaultSources.json";

export const DEFAULT_SOURCES_REVISION = 3;

export const DEPRECATED_BUILTIN_SOURCE_IDS: readonly string[] = [
  "gh-dc190-manifesthub",
  "gh-steamtoolsapp-manifesthub",
  "gh-manilua-manifesthub3",
  "gh-nsymptotic-manifesthub2",
  "api-depotsdata-jsdelivr",
  "api-manifesthubfork-keys-jsdelivr",
];

interface DefaultSourceEntry {
  id: string;
  name: string;
  kind: SourceKind;
  repo_or_url: string;
  branch_template?: string | null;
  enabled?: boolean;
  headers?: Record<string, string>;
  adapter?: SourceAdapter;
  index_url?: string | null;
  since?: number;
}

export interface DefaultSourceSeed extends SourceConfig {
  since: number;
}

export function getDefaultSourceSeeds(): DefaultSourceSeed[] {
  return (defaultSources as DefaultSourceEntry[]).map((entry, index) => ({
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    enabled: entry.enabled ?? true,
    priority: (index + 1) * 10,
    repo_or_url: entry.repo_or_url,
    api_key: null,
    branch_template:
      entry.branch_template ??
      (entry.kind === "git_hub_repo" ? "{appid}" : null),
    headers: entry.headers ?? {},
    adapter: entry.adapter ?? "auto",
    index_url: entry.index_url ?? null,
    since: entry.since ?? 1,
  }));
}

export function getDefaultSources(): SourceConfig[] {
  return getDefaultSourceSeeds().map(({ since: _since, ...source }) => source);
}
