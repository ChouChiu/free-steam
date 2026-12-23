import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { resolveSourceAdapter } from "../shared/sourceClassify.ts";
import { ensureDepotKeysSynced } from "./depotKeys.ts";
import { buildSourceHeaders } from "./httpApi.ts";
import type { SourcesRepo } from "./repo.ts";
import { fetchKeysViaKeyLua } from "./steamLua.ts";

export async function resolveKeysFromPools(
  http: HttpClientPool,
  repo: SourcesRepo,
  config: AppConfig,
  depotIds: number[],
  appId: number,
  signal?: AbortSignal,
): Promise<Map<number, string>> {
  const keys = new Map<number, string>();
  if (!depotIds.length) return keys;
  const remaining = () => depotIds.filter((depotId) => !keys.has(depotId));
  const sources = [...config.sources]
    .filter((source) => source.enabled)
    .sort((a, b) => a.priority - b.priority);

  const keyDbSources = sources.filter(
    (source) => resolveSourceAdapter(source) === "key_db",
  );
  for (const source of keyDbSources) {
    if (!remaining().length) break;
    try {
      await ensureDepotKeysSynced(
        http,
        repo,
        source.id,
        source.repo_or_url,
        config,
        signal,
        buildSourceHeaders(source),
      );
    } catch {
      // Try the next key database source
    }
    const batch = repo.getDepotKeysBatch(source.id, remaining());
    for (const [depotId, key] of batch) keys.set(depotId, key);
  }

  for (const source of sources) {
    if (!remaining().length) break;
    if (resolveSourceAdapter(source) !== "key_lua") continue;
    try {
      const luaKeys = await fetchKeysViaKeyLua(
        http,
        source,
        config,
        appId,
        signal,
      );
      for (const [depotId, key] of luaKeys) {
        if (!keys.has(depotId)) keys.set(depotId, key);
      }
    } catch {
      // Try the next KeySteam Lua source
    }
  }

  return keys;
}
