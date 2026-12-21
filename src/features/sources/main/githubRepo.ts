import { AppError, formatError } from "@shared/main/error.ts";
import {
  type DepotManifest,
  luaTextToBundle,
  type ManifestBundle,
  mergeDepot,
  parseManifestFilename,
  parseZipBytesAsync,
} from "@shared/main/manifest.ts";
import {
  drainResponse,
  githubGet,
  githubGetResilient,
  type HttpClientPool,
  rewriteGithubUrl,
} from "@shared/main/net.ts";
import { readDepotKeys } from "@shared/steam/vdf.ts";
import type {
  AppConfig,
  ProbeResult,
  SourceConfig,
} from "@shared/types/index.ts";
import pLimit from "p-limit";

const MAX_CONCURRENT_DOWNLOADS = 6;

interface GitTreeResponse {
  tree?: Array<{ path: string; type: string }>;
}

type EntryJob =
  | { kind: "lua"; url: string }
  | { kind: "vdf"; url: string }
  | {
      kind: "manifest";
      url: string;
      depotId: number;
      manifestId: string;
      filename: string;
    };

type DownloadedEntry =
  | { kind: "lua"; text: string }
  | { kind: "vdf"; text: string }
  | {
      kind: "manifest";
      depotId: number;
      manifestId: string;
      filename: string;
      bytes: Uint8Array;
    };

export async function fetchGithubRepo(
  http: HttpClientPool,
  src: SourceConfig,
  cfg: AppConfig,
  appId: number,
  signal?: AbortSignal,
): Promise<ManifestBundle> {
  const repo = src.repo_or_url.trim().replace(/^\/+|\/+$/g, "");
  const branch = (src.branch_template ?? "{appid}").replace(
    "{appid}",
    String(appId),
  );

  // Fast-path: single ZIP archive from codeload (0 REST API rate-limit quota).
  const zipUrl = `https://codeload.github.com/${repo}/zip/refs/heads/${branch}`;
  try {
    const resp = await githubGetResilient(http, zipUrl, cfg, { signal });
    if (resp.status === 404) {
      await drainResponse(resp);
      throw AppError.source(`[${src.name}] HTTP 404 for branch '${branch}'`);
    }
    if (resp.ok) {
      const bytes = new Uint8Array(await resp.arrayBuffer());
      try {
        return await parseZipBytesAsync(appId, src.id, bytes);
      } catch {
        // Fall through to Git Trees API
      }
    } else {
      await drainResponse(resp);
    }
  } catch (err) {
    if (err instanceof AppError && err.message.includes("HTTP 404")) {
      throw err;
    }
    // Fall through to Git Trees API
  }

  const treeUrl = `https://api.github.com/repos/${repo}/git/trees/${branch}?recursive=1`;
  const resp = await githubGet(http, treeUrl, cfg, { signal });
  if (!resp.ok) {
    await drainResponse(resp);
    throw AppError.source(
      `[${src.name}] HTTP ${resp.status} for branch '${branch}'`,
    );
  }

  const tree = (await resp.json()) as GitTreeResponse;
  const jobs: EntryJob[] = [];

  for (const entry of tree.tree ?? []) {
    if (entry.type !== "blob") continue;
    const lower = entry.path.toLowerCase();
    const rawUrl = `https://raw.githubusercontent.com/${repo}/${branch}/${entry.path}`;

    if (lower.endsWith(".lua")) {
      jobs.push({ kind: "lua", url: rawUrl });
    } else if (
      lower.endsWith(".vdf") &&
      (lower.includes("key") || lower.includes("config"))
    ) {
      jobs.push({ kind: "vdf", url: rawUrl });
    } else if (lower.endsWith(".manifest")) {
      const fname = entry.path.slice(entry.path.lastIndexOf("/") + 1);
      const parsed = parseManifestFilename(fname);
      if (parsed) {
        jobs.push({
          kind: "manifest",
          url: rawUrl,
          depotId: parsed[0],
          manifestId: parsed[1],
          filename: fname,
        });
      }
    }
  }

  const limit = pLimit(MAX_CONCURRENT_DOWNLOADS);
  const results = await Promise.all(
    jobs.map((job) =>
      limit(async (): Promise<DownloadedEntry | null> => {
        try {
          const r = await githubGetResilient(http, job.url, cfg, { signal });
          if (!r.ok) {
            await drainResponse(r);
            return null;
          }
          if (job.kind === "lua") return { kind: "lua", text: await r.text() };
          if (job.kind === "vdf") return { kind: "vdf", text: await r.text() };
          return {
            kind: "manifest",
            depotId: job.depotId,
            manifestId: job.manifestId,
            filename: job.filename,
            bytes: new Uint8Array(await r.arrayBuffer()),
          };
        } catch {
          return null;
        }
      }),
    ),
  );

  const depotMap = new Map<number, DepotManifest>();
  const dlcIdSet = new Set<number>();
  const tokens: Array<[number, string]> = [];

  for (const item of results) {
    if (!item) continue;
    if (item.kind === "lua") {
      const bundle = luaTextToBundle(appId, src.id, item.text, appId);
      if (bundle) {
        for (const d of bundle.depots) {
          mergeDepot(depotMap, d.depot_id, d.manifest_id, d.decryption_key);
        }
        for (const dlc of bundle.dlc_ids) {
          dlcIdSet.add(dlc);
        }
        tokens.push(...bundle.tokens);
      }
    } else if (item.kind === "vdf") {
      for (const [depotId, key] of readDepotKeys(item.text)) {
        mergeDepot(depotMap, depotId, null, key);
      }
    } else {
      const existing = depotMap.get(item.depotId);
      if (existing) {
        existing.manifest_id = item.manifestId;
        existing.manifest_filename = item.filename;
        existing.manifest_bytes = item.bytes;
      } else {
        depotMap.set(item.depotId, {
          depot_id: item.depotId,
          manifest_id: item.manifestId,
          decryption_key: null,
          manifest_filename: item.filename,
          manifest_bytes: item.bytes,
        });
      }
    }
  }

  if (depotMap.size === 0) {
    throw AppError.source(
      `[${src.name}] No manifest or key files found for AppID ${appId}`,
    );
  }

  return {
    app_id: appId,
    source_id: src.id,
    depots: Array.from(depotMap.values()).sort(
      (a, b) => a.depot_id - b.depot_id,
    ),
    dlc_ids: Array.from(dlcIdSet),
    tokens,
  };
}

export async function pingGithubRepo(
  http: HttpClientPool,
  src: SourceConfig,
  cfg: AppConfig,
): Promise<ProbeResult> {
  const repo = src.repo_or_url.trim().replace(/^\/+|\/+$/g, "");
  const url = rewriteGithubUrl(`https://github.com/${repo}`, cfg.github_mirror);
  const start = Date.now();
  try {
    const resp = await http.request(url, cfg, { method: "HEAD" });
    const ms = Date.now() - start;
    await drainResponse(resp);
    return {
      source_id: src.id,
      ok: resp.status >= 200 && resp.status < 400,
      latency_ms: ms,
      message: `HTTP ${resp.status} (${ms}ms)`,
    };
  } catch (err) {
    return {
      source_id: src.id,
      ok: false,
      latency_ms: Date.now() - start,
      message: formatError(err),
    };
  }
}
