import type { SourceConfig } from "@shared/types/index.ts";

export function isDepotHydrator(source: SourceConfig): boolean {
  return (
    source.kind === "http_api" &&
    source.repo_or_url.includes("{depotid}") &&
    source.repo_or_url.includes("{manifestid}")
  );
}

export function isDepotKeysDbSource(source: SourceConfig): boolean {
  return (
    source.kind === "http_api" &&
    source.repo_or_url.trim().toLowerCase().endsWith("depotkeys.json")
  );
}

export function isCdnSource(source: SourceConfig): boolean {
  if (
    source.kind !== "http_api" ||
    isDepotKeysDbSource(source) ||
    isDepotHydrator(source)
  ) {
    return false;
  }
  const lower = source.repo_or_url.trim().toLowerCase();
  return lower.includes("jsdelivr.net") || lower.includes(".r2.dev");
}

export function sourceNeedsApiKey(source: SourceConfig): boolean {
  return (
    source.kind === "http_api" &&
    !source.api_key?.trim() &&
    source.repo_or_url.includes("{apikey}")
  );
}
