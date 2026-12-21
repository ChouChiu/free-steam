import type { SourceConfig } from "@shared/types/index.ts";

export function sourceNeedsKey(source: SourceConfig): boolean {
  if (source.kind !== "http_api" || source.api_key?.trim()) return false;
  return (
    source.repo_or_url.includes("{apikey}") ||
    /ryuu\.lol|manifestdex\.com|hubcapmanifest\.com/i.test(source.repo_or_url)
  );
}
