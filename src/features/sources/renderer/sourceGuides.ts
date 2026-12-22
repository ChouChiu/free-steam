import apiKeyGuides from "../shared/apiKeyGuides.json";
import externalSites from "./externalSites.json";

export interface ApiKeyGuide {
  sourceId: string;
  hostMatch: string;
  authHeader?: string;
  docsUrl: string;
  providerName: string;
  hintZh: string;
  hintEn: string;
}

export interface ExternalManifestSite {
  label: string;
  url: string;
}

export const API_KEY_GUIDES: readonly ApiKeyGuide[] = apiKeyGuides;
export const EXTERNAL_MANIFEST_SITES: readonly ExternalManifestSite[] =
  externalSites;

export function findApiKeyGuide(
  sourceId: string | undefined,
  url: string,
): ApiKeyGuide | null {
  const normalizedUrl = url.trim().toLowerCase();
  return (
    API_KEY_GUIDES.find(
      (guide) =>
        sourceId === guide.sourceId || normalizedUrl.includes(guide.hostMatch),
    ) ?? null
  );
}
