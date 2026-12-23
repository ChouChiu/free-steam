import { parseLua } from "../steam/luaScript.ts";
import { isValidHexKey, readDepotKeys } from "../steam/vdf.ts";
import { unzipAsync } from "./archive.ts";
import { AppError, formatError } from "./error.ts";

export interface DepotManifest {
  depot_id: number;
  manifest_id: string | null;
  decryption_key: string | null;
  manifest_filename: string | null;
  manifest_bytes: Uint8Array | null;
}

export interface ManifestBundle {
  app_id: number;
  source_id: string;
  depots: DepotManifest[];
  dlc_ids: number[];
  tokens: [number, string][];
}

const utf8Decoder = new TextDecoder("utf-8", { fatal: false });

export function parseManifestFilename(
  filename: string,
): [number, string] | null {
  const match = filename.match(/^(\d+)_(\d+)\.manifest$/);
  return match ? [Number(match[1]), match[2]] : null;
}

export function mergeDepot(
  depots: Map<number, DepotManifest>,
  depotId: number,
  manifestId: string | null,
  decryptionKey: string | null,
  manifestFilename: string | null = null,
  manifestBytes: Uint8Array | null = null,
): void {
  const existing = depots.get(depotId);
  if (!existing) {
    depots.set(depotId, {
      depot_id: depotId,
      manifest_id: manifestId,
      decryption_key: decryptionKey,
      manifest_filename: manifestFilename,
      manifest_bytes: manifestBytes,
    });
    return;
  }
  if (!existing.decryption_key && decryptionKey) {
    existing.decryption_key = decryptionKey;
  }
  if (manifestBytes) {
    existing.manifest_id = manifestId ?? existing.manifest_id;
    existing.manifest_filename = manifestFilename;
    existing.manifest_bytes = manifestBytes;
  } else if (!existing.manifest_id && manifestId) {
    existing.manifest_id = manifestId;
  }
}

export function mergeMissingManifestData(
  target: ManifestBundle,
  donor: ManifestBundle,
): number {
  const byDepotId = new Map(
    target.depots.map((depot) => [depot.depot_id, depot]),
  );
  let changed = 0;

  for (const incoming of donor.depots) {
    const existing = byDepotId.get(incoming.depot_id);
    if (!existing) {
      if (incoming.decryption_key) {
        const copy: DepotManifest = {
          ...incoming,
          manifest_bytes: incoming.manifest_bytes
            ? new Uint8Array(incoming.manifest_bytes)
            : null,
        };
        target.depots.push(copy);
        byDepotId.set(copy.depot_id, copy);
        changed++;
      }
      continue;
    }

    let touched = false;
    if (!existing.manifest_id && incoming.manifest_id) {
      existing.manifest_id = incoming.manifest_id;
      touched = true;
    }
    if (!existing.decryption_key && incoming.decryption_key) {
      existing.decryption_key = incoming.decryption_key;
      touched = true;
    }
    if (
      !existing.manifest_bytes &&
      incoming.manifest_bytes &&
      (!existing.manifest_id || existing.manifest_id === incoming.manifest_id)
    ) {
      existing.manifest_id = incoming.manifest_id ?? existing.manifest_id;
      existing.manifest_bytes = new Uint8Array(incoming.manifest_bytes);
      existing.manifest_filename = incoming.manifest_filename;
      touched = true;
    }
    if (touched) changed++;
  }

  if (changed) {
    target.depots.sort((a, b) => a.depot_id - b.depot_id);
  }

  const dlcIds = new Set([...target.dlc_ids, ...donor.dlc_ids]);
  target.dlc_ids = [...dlcIds].sort((a, b) => a - b);
  const tokenIds = new Set(target.tokens.map(([appId]) => appId));
  for (const token of donor.tokens) {
    if (!tokenIds.has(token[0])) {
      target.tokens.push(token);
      tokenIds.add(token[0]);
    }
  }
  return changed;
}

function scoreBundleRichness(bundle: ManifestBundle): number {
  let keys = 0;
  let manifestBytes = 0;
  let manifestIds = 0;
  for (const depot of bundle.depots) {
    if (depot.decryption_key) keys++;
    if (depot.manifest_bytes) manifestBytes++;
    if (depot.manifest_id) manifestIds++;
  }
  return (
    keys * 4 +
    manifestBytes * 3 +
    manifestIds +
    Math.min(bundle.dlc_ids.length, 20)
  );
}

export function mergeManifestBundles(
  bundles: ManifestBundle[],
): ManifestBundle {
  if (!bundles.length) {
    throw AppError.source("Cannot merge an empty list of manifest bundles");
  }
  if (bundles.length === 1) return bundles[0];
  const ranked = [...bundles].sort(
    (a, b) => scoreBundleRichness(b) - scoreBundleRichness(a),
  );
  const primary: ManifestBundle = {
    app_id: ranked[0].app_id,
    source_id: ranked[0].source_id,
    depots: ranked[0].depots.map((depot) => ({
      ...depot,
      manifest_bytes: depot.manifest_bytes
        ? new Uint8Array(depot.manifest_bytes)
        : null,
    })),
    dlc_ids: [...new Set(ranked[0].dlc_ids)].sort((a, b) => a - b),
    tokens: [...ranked[0].tokens],
  };
  for (let i = 1; i < ranked.length; i++) {
    mergeMissingManifestData(primary, ranked[i]);
  }
  return primary;
}

export function isZipMagic(bytes: Uint8Array): boolean {
  return (
    bytes.byteLength >= 4 &&
    bytes[0] === 0x50 &&
    bytes[1] === 0x4b &&
    bytes[2] === 0x03 &&
    bytes[3] === 0x04
  );
}

export function luaTextToBundle(
  appIdHint: number,
  sourceId: string,
  luaText: string,
  fallbackAppId: number | null = appIdHint > 0 ? appIdHint : null,
): ManifestBundle | null {
  const parsed = parseLua(luaText, fallbackAppId);
  if (!parsed.depots.length && !parsed.dlc_ids.length) return null;
  return {
    app_id: appIdHint > 0 ? appIdHint : parsed.app_id,
    source_id: sourceId,
    depots: parsed.depots.map((depot) => ({
      ...depot,
      manifest_filename: null,
      manifest_bytes: null,
    })),
    dlc_ids: parsed.dlc_ids,
    tokens: parsed.tokens,
  };
}

export function isManifestZipEntry({ name }: { name: string }): boolean {
  if (name.endsWith("/")) return false;
  const lower = name.toLowerCase();
  return (
    lower.endsWith(".lua") ||
    lower.endsWith(".manifest") ||
    (lower.endsWith(".vdf") &&
      (lower.includes("key") || lower.includes("config")))
  );
}

export function buildBundleFromEntries(
  appIdHint: number,
  sourceId: string,
  entries: Record<string, Uint8Array>,
): ManifestBundle {
  const depots = new Map<number, DepotManifest>();
  const dlcIds = new Set<number>();
  const tokens: [number, string][] = [];
  let appId = appIdHint;

  for (const [entryPath, content] of Object.entries(entries)) {
    if (entryPath.endsWith("/")) continue;
    const lower = entryPath.toLowerCase();
    const filename = entryPath.slice(entryPath.lastIndexOf("/") + 1);

    if (lower.endsWith(".lua")) {
      const stem = filename.slice(0, -4);
      const inferredFallback =
        appId > 0 ? appId : /^\d+$/.test(stem) ? Number(stem) : null;
      const parsed = parseLua(utf8Decoder.decode(content), inferredFallback);
      if (!appId && parsed.app_id > 0) appId = parsed.app_id;
      for (const depot of parsed.depots) {
        mergeDepot(
          depots,
          depot.depot_id,
          depot.manifest_id,
          depot.decryption_key,
        );
      }
      for (const dlcId of parsed.dlc_ids) dlcIds.add(dlcId);
      tokens.push(...parsed.tokens);
    } else if (
      lower.endsWith(".vdf") &&
      (lower.includes("key") || lower.includes("config"))
    ) {
      for (const [depotId, key] of readDepotKeys(utf8Decoder.decode(content))) {
        mergeDepot(depots, depotId, null, key);
      }
    } else if (lower.endsWith(".manifest")) {
      const parsedName = parseManifestFilename(filename);
      if (parsedName) {
        mergeDepot(
          depots,
          parsedName[0],
          parsedName[1],
          null,
          filename,
          content,
        );
      }
    }
  }

  if (!depots.size && !dlcIds.size) {
    throw AppError.archive(
      "Archive contains no .manifest, .lua, or key .vdf entries",
    );
  }

  return {
    app_id: appId,
    source_id: sourceId,
    depots: [...depots.values()].sort((a, b) => a.depot_id - b.depot_id),
    dlc_ids: [...dlcIds],
    tokens,
  };
}

export async function parseZipBytesAsync(
  appIdHint: number,
  sourceId: string,
  zipBytes: Uint8Array,
): Promise<ManifestBundle> {
  try {
    const entries = await unzipAsync(zipBytes, isManifestZipEntry);
    return buildBundleFromEntries(appIdHint, sourceId, entries);
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw AppError.archive(formatError(error));
  }
}

export function validateHexKeyOrNull(raw: unknown): string | null {
  return typeof raw === "string" && isValidHexKey(raw)
    ? raw.trim().toLowerCase()
    : null;
}
