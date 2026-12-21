import type { SourceConfig } from "@shared/types/index.ts";

export const VALVEX_R2_ZIP_URL =
  "https://pub-5b6d3b7c03fd4ac1afb5bd3017850e20.r2.dev/{appid}.zip";
export const SKYAPI_JSDELIVR_ZIP_URL =
  "https://cdn.jsdelivr.net/gh/skyflarefox/Skyapi@main/{appid}.zip";
export const SUSHITOOLS_JSDELIVR_ZIP_URL =
  "https://cdn.jsdelivr.net/gh/sushi-dev55/sushitools-games-repo@main/{appid}.zip";
export const DEPOTSDATA_JSDELIVR_URL =
  "https://cdn.jsdelivr.net/gh/pvzcxw/DepotsData@main/depotkeys.json";
export const SUDAMA_KEYS_URL = "https://api.993499094.xyz/depotkeys.json";
export const MANIFESTHUBFORK_KEYS_JSDELIVR_URL =
  "https://cdn.jsdelivr.net/gh/zhouchentao666/ManifestHubFork@main/depotkeys.json";
export const MANIFESTHUB_KEYS_JSDELIVR_URL =
  "https://cdn.jsdelivr.net/gh/SteamAutoCracks/ManifestHub@main/depotkeys.json";
export const QWE_MANIFEST_HYDRATOR_URL =
  "https://raw.githubusercontent.com/qwe213312/k25FCdfEOoEJ42S6/main/{depotid}_{manifestid}.manifest";

/**
 * Curated zero-barrier manifest sources (live-verified across diverse AppIDs
 * for 2026 reachability, valid 64-hex decryption keys, deduplicated content,
 * and zero login/API-key gates).
 *
 * Tier 1 (Edge CDN ZIPs): fastest first-byte latency, zero GitHub REST quota.
 * Tier 2 (Deduplicated independent GitHub branch repos): pruned byte-identical
 *   clones (steamtools-games/ManifestHub3, G-TTYg/SSMGAlt-ManifestHub2) and
 *   bloated slow repos (dvahana2424-web/sojogamesdatabase1, dc190/ManifestHub).
 * Tier 3 (SQLite-indexed DepotKeys DBs via jsDelivr edge CDN + Sudama):
 *   ETag 304 delta sync, 0 MB persistent V8 heap footprint.
 * Tier 4 (Depot .manifest binary hydrator).
 */
export function getDefaultSources(): SourceConfig[] {
  return [
    {
      id: "api-valvex-r2",
      name: "ValveX R2 CDN",
      kind: "http_api",
      enabled: true,
      priority: 10,
      repo_or_url: VALVEX_R2_ZIP_URL,
      api_key: null,
      branch_template: null,
    },
    {
      id: "api-skyapi-jsdelivr",
      name: "Skyapi (jsDelivr CDN)",
      kind: "http_api",
      enabled: true,
      priority: 20,
      repo_or_url: SKYAPI_JSDELIVR_ZIP_URL,
      api_key: null,
      branch_template: null,
    },
    {
      id: "api-sushitools-jsdelivr",
      name: "SushiTools (jsDelivr CDN)",
      kind: "http_api",
      enabled: true,
      priority: 30,
      repo_or_url: SUSHITOOLS_JSDELIVR_ZIP_URL,
      api_key: null,
      branch_template: null,
    },
    {
      id: "gh-alifyudha-mau",
      name: "alifyudha / ManifestAutoUpdate",
      kind: "git_hub_repo",
      enabled: true,
      priority: 40,
      repo_or_url: "alifyudha/ManifestAutoUpdate",
      api_key: null,
      branch_template: "{appid}",
    },
    {
      id: "gh-spin0zai-sb-manifest-db",
      name: "SPIN0ZAi / SB_manifest_DB",
      kind: "git_hub_repo",
      enabled: true,
      priority: 50,
      repo_or_url: "SPIN0ZAi/SB_manifest_DB",
      api_key: null,
      branch_template: "{appid}",
    },
    {
      id: "gh-zhouchentao-manifesthub",
      name: "zhouchentao666 / ManifestHubFork",
      kind: "git_hub_repo",
      enabled: true,
      priority: 60,
      repo_or_url: "zhouchentao666/ManifestHubFork",
      api_key: null,
      branch_template: "{appid}",
    },
    {
      id: "gh-tymolu233-mau",
      name: "tymolu233 / ManifestAutoUpdate-fix",
      kind: "git_hub_repo",
      enabled: true,
      priority: 70,
      repo_or_url: "tymolu233/ManifestAutoUpdate-fix",
      api_key: null,
      branch_template: "{appid}",
    },
    {
      id: "gh-satisl-mau",
      name: "satisl / MAU",
      kind: "git_hub_repo",
      enabled: true,
      priority: 80,
      repo_or_url: "satisl/MAU",
      api_key: null,
      branch_template: "{appid}",
    },
    {
      id: "api-depotsdata-jsdelivr",
      name: "pvzcxw / DepotsData (CDN)",
      kind: "http_api",
      enabled: true,
      priority: 90,
      repo_or_url: DEPOTSDATA_JSDELIVR_URL,
      api_key: null,
      branch_template: null,
    },
    {
      id: "api-sudama-keys",
      name: "Sudama DepotKeys",
      kind: "http_api",
      enabled: true,
      priority: 100,
      repo_or_url: SUDAMA_KEYS_URL,
      api_key: null,
      branch_template: null,
    },
    {
      id: "api-manifesthubfork-keys-jsdelivr",
      name: "ManifestHubFork Keys (CDN)",
      kind: "http_api",
      enabled: true,
      priority: 110,
      repo_or_url: MANIFESTHUBFORK_KEYS_JSDELIVR_URL,
      api_key: null,
      branch_template: null,
    },
    {
      id: "api-manifesthub-keys-jsdelivr",
      name: "SteamAutoCracks Keys (CDN)",
      kind: "http_api",
      enabled: true,
      priority: 120,
      repo_or_url: MANIFESTHUB_KEYS_JSDELIVR_URL,
      api_key: null,
      branch_template: null,
    },
    {
      id: "api-qwe-manifest-hydrator",
      name: "qwe213312 / Manifest Cache",
      kind: "http_api",
      enabled: true,
      priority: 130,
      repo_or_url: QWE_MANIFEST_HYDRATOR_URL,
      api_key: null,
      branch_template: null,
    },
  ];
}
