import type { SourceAdapter, SourceConfig } from "@shared/types/index.ts";

export type ResolvedSourceAdapter = Exclude<SourceAdapter, "auto">;

export function resolveSourceAdapter(
  source: SourceConfig,
): ResolvedSourceAdapter {
  if (source.adapter && source.adapter !== "auto") return source.adapter;
  if (source.kind === "git_hub_repo") return "bundle";
  const url = source.repo_or_url.trim();
  const lower = url.toLowerCase();
  if (url.includes("{depotid}") && url.includes("{manifestid}")) {
    return "hydrator";
  }
  if (lower.endsWith("depotkeys.json")) return "key_db";
  return "bundle";
}

export function isDepotHydrator(source: SourceConfig): boolean {
  return resolveSourceAdapter(source) === "hydrator";
}

export function isHydratorSource(source: SourceConfig): boolean {
  const adapter = resolveSourceAdapter(source);
  return adapter === "hydrator" || adapter === "steam_cdn";
}

export function isDepotKeysDbSource(source: SourceConfig): boolean {
  return resolveSourceAdapter(source) === "key_db";
}

export function isBundleArchiveSource(source: SourceConfig): boolean {
  return resolveSourceAdapter(source) === "bundle_archive";
}

export function isCdnSource(source: SourceConfig): boolean {
  if (resolveSourceAdapter(source) !== "bundle") return false;
  const lower = source.repo_or_url.trim().toLowerCase();
  return lower.includes("jsdelivr.net") || lower.includes(".r2.dev");
}

export function sourceNeedsApiKey(source: SourceConfig): boolean {
  if (source.kind !== "http_api") return false;
  if (source.api_key?.trim()) return false;
  if (source.repo_or_url.includes("{apikey}")) return true;
  return Object.values(source.headers ?? {}).some((value) =>
    value.includes("{apikey}"),
  );
}
