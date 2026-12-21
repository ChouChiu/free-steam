import fsp from "node:fs/promises";
import path from "node:path";
import { zipAsync } from "@shared/main/archive.ts";
import { AppError, formatError } from "@shared/main/error.ts";
import {
  luaTextToBundle,
  type ManifestBundle,
  parseManifestFilename,
  parseZipBytesAsync,
} from "@shared/main/manifest.ts";
import { parseLua } from "@shared/steam/luaScript.ts";
import type {
  BatchExportItemResult,
  PackagePreview,
  SteamEnvironment,
} from "@shared/types/index.ts";
import pLimit from "p-limit";

const textEncoder = new TextEncoder();
const strToU8 = (s: string) => textEncoder.encode(s);

const EXPORT_CONCURRENCY = 4;
const MANIFEST_READ_CONCURRENCY = 12;
const DIGITS_RE = /^\d+$/;

export async function parseLocalPackage(
  filePath: string,
): Promise<ManifestBundle> {
  const ext = path.extname(filePath).replace(/^\./, "").toLowerCase();
  const baseName = path.basename(filePath);
  const stem = path.basename(filePath, path.extname(filePath));

  if (ext === "zip") {
    // Buffer extends Uint8Array — pass directly with zero copy
    const data = await fsp.readFile(filePath);
    const firstPart = stem.split("_")[0] ?? "";
    const hint = DIGITS_RE.test(firstPart) ? Number(firstPart) : 0;
    return parseZipBytesAsync(hint, "local-zip", data);
  }

  if (ext === "lua") {
    const text = await fsp.readFile(filePath, "utf8");
    const fallback = DIGITS_RE.test(stem) ? Number(stem) : null;
    const bundle = luaTextToBundle(0, "local-lua", text, fallback);
    if (!bundle || bundle.app_id === 0) {
      throw AppError.invalidInput(
        "Unable to infer AppID from Lua file; rename as <appid>.lua or include addappid(id)",
      );
    }
    return bundle;
  }

  if (ext === "manifest") {
    const parsed = parseManifestFilename(baseName);
    if (!parsed) {
      throw AppError.invalidInput(
        `Invalid manifest filename format; expected <depotid>_<manifestid>.manifest (got: ${baseName})`,
      );
    }
    const [depotId, manifestId] = parsed;
    // Zero-copy reuse of Buffer as Uint8Array
    const bytes = await fsp.readFile(filePath);
    return {
      app_id: depotId,
      source_id: "local-manifest",
      depots: [
        {
          depot_id: depotId,
          manifest_id: manifestId,
          decryption_key: null,
          manifest_filename: baseName,
          manifest_bytes: bytes,
        },
      ],
      dlc_ids: [],
      tokens: [],
    };
  }

  throw AppError.invalidInput(
    `Unsupported file type: .${ext} (supported: .zip, .lua, .manifest)`,
  );
}

export async function inspectLocalPackage(
  filePath: string,
): Promise<PackagePreview> {
  const bundle = await parseLocalPackage(filePath);
  const fileKind = path.extname(filePath).replace(/^\./, "").toLowerCase();
  const manifestCount = bundle.depots.filter(
    (d) => d.manifest_id !== null || d.manifest_bytes !== null,
  ).length;
  const hasDecryptionKeys = bundle.depots.some((d) =>
    Boolean(d.decryption_key && d.decryption_key.trim().length > 0),
  );

  return {
    app_id: bundle.app_id,
    file_kind: fileKind,
    source_path: filePath,
    depot_count: bundle.depots.length,
    manifest_count: manifestCount,
    dlc_ids: bundle.dlc_ids,
    token_count: bundle.tokens.length,
    has_decryption_keys: hasDecryptionKeys,
  };
}

export async function exportGameToZip(
  env: SteamEnvironment,
  appId: number,
  outputPath: string,
): Promise<number> {
  const luaPath = path.join(env.stplugin_dir, `${appId}.lua`);
  const files: Record<string, Uint8Array> = {};
  let count = 0;

  const manifestTargets: Array<[number, string]> = [];
  try {
    const content = await fsp.readFile(luaPath, "utf8");
    const parsed = parseLua(content, appId);
    for (const d of parsed.depots) {
      if (d.manifest_id) manifestTargets.push([d.depot_id, d.manifest_id]);
    }
    files[`${appId}.lua`] = strToU8(content);
    count += 1;
  } catch {
    // Missing lua file is allowed
  }

  const readLimit = pLimit(MANIFEST_READ_CONCURRENCY);
  const manifestResults = await Promise.all(
    manifestTargets.map(([depotId, mid]) =>
      readLimit(async () => {
        const fname = `${depotId}_${mid}.manifest`;
        const candidates = [
          path.join(env.depotcache_dir, fname),
          path.join(env.config_depotcache_dir, fname),
        ];
        for (const candidate of candidates) {
          try {
            const bytes = await fsp.readFile(candidate);
            return { fname, bytes };
          } catch {
            // Try next candidate
          }
        }
        return null;
      }),
    ),
  );

  for (const res of manifestResults) {
    if (res) {
      files[`depotcache/${res.fname}`] = res.bytes;
      count += 1;
    }
  }

  await fsp.mkdir(path.dirname(outputPath) || ".", { recursive: true });
  const zipBytes = await zipAsync(files, { level: 1 });
  await fsp.writeFile(outputPath, zipBytes);
  return count;
}

export async function batchExportGamesToDir(
  env: SteamEnvironment,
  appIds: number[],
  outputDir: string,
): Promise<BatchExportItemResult[]> {
  await fsp.mkdir(outputDir, { recursive: true });
  const limit = pLimit(EXPORT_CONCURRENCY);
  return Promise.all(
    appIds.map((appId) =>
      limit(async () => {
        const outputPath = path.join(outputDir, `${appId}.zip`);
        try {
          const filesWritten = await exportGameToZip(env, appId, outputPath);
          return {
            app_id: appId,
            ok: true,
            files_written: filesWritten,
            output_path: outputPath,
            error: null,
          };
        } catch (err) {
          return {
            app_id: appId,
            ok: false,
            files_written: 0,
            output_path: outputPath,
            error: formatError(err),
          };
        }
      }),
    ),
  );
}
