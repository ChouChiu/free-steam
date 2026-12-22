import type { SourceConfig, SourceKind } from "@shared/types/index.ts";
import defaultSources from "./defaultSources.json";

interface DefaultSourceEntry {
  id: string;
  name: string;
  kind: SourceKind;
  repo_or_url: string;
  branch_template?: string | null;
}

export function getDefaultSources(): SourceConfig[] {
  return (defaultSources as DefaultSourceEntry[]).map((entry, index) => ({
    id: entry.id,
    name: entry.name,
    kind: entry.kind,
    enabled: true,
    priority: (index + 1) * 10,
    repo_or_url: entry.repo_or_url,
    api_key: null,
    branch_template:
      entry.branch_template ??
      (entry.kind === "git_hub_repo" ? "{appid}" : null),
  }));
}
