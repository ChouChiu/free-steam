import externalSites from "./externalSites.json";

export interface ExternalManifestSite {
  label: string;
  url: string;
}

export const EXTERNAL_MANIFEST_SITES: readonly ExternalManifestSite[] =
  externalSites;
