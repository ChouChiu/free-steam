#!/usr/bin/env bun
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const sourcePath = path.resolve(
  here,
  "../src/features/sources/main/defaultSources.json",
);
const entries = JSON.parse(fs.readFileSync(sourcePath, "utf8"));
const args = new Set(process.argv.slice(2));
const includeDisabled = args.has("--all");
const appsArg = process.argv.find((arg) => arg.startsWith("--apps="));
const sampleApps = appsArg
  ? appsArg
      .slice("--apps=".length)
      .split(",")
      .map((value) => Number(value.trim()))
      .filter((value) => Number.isInteger(value) && value > 0)
  : [730, 1245620];
const timeoutMs = 20_000;

function buildHeaders(source, withKey = false) {
  const headers = {};
  for (const [name, rawValue] of Object.entries(source.headers ?? {})) {
    headers[name] = withKey
      ? rawValue.replaceAll("{apikey}", process.env.FREESTEAM_API_KEY ?? "")
      : rawValue.replaceAll("{apikey}", "");
  }
  if (
    !Object.keys(headers).some((name) => name.toLowerCase() === "user-agent")
  ) {
    headers["User-Agent"] = "FreeSteam/audit";
  }
  return headers;
}

function probeUrl(source, appId) {
  if (source.kind === "git_hub_repo") {
    const branch = (source.branch_template ?? "{appid}").replace(
      "{appid}",
      String(appId),
    );
    return `https://codeload.github.com/${source.repo_or_url}/zip/refs/heads/${branch}`;
  }
  if (source.adapter === "key_lua" && source.index_url) return source.index_url;
  if (source.adapter === "steam_cdn") return source.repo_or_url;
  if (
    source.repo_or_url.includes("{depotid}") ||
    source.repo_or_url.includes("{manifestid}")
  ) {
    return source.repo_or_url
      .replaceAll("{depotid}", "441")
      .replaceAll("{manifestid}", "1")
      .replaceAll("{apikey}", "");
  }
  return source.repo_or_url
    .replaceAll("{appid}", String(appId))
    .replaceAll("{apikey}", "");
}

async function timedFetch(url, options) {
  const startedAt = performance.now();
  try {
    const response = await fetch(url, {
      ...options,
      redirect: "follow",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const elapsed = Math.round(performance.now() - startedAt);
    const contentType = response.headers.get("content-type") ?? "";
    const contentLength = response.headers.get("content-length") ?? "";
    await response.body?.cancel().catch(() => undefined);
    return { status: response.status, elapsed, contentType, contentLength };
  } catch (error) {
    return {
      status: 0,
      elapsed: Math.round(performance.now() - startedAt),
      contentType: "",
      contentLength: "",
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

const selected = entries.filter(
  (entry) => includeDisabled || entry.enabled !== false,
);
let failures = 0;
for (const source of selected) {
  const isHydrator =
    source.adapter === "hydrator" ||
    (source.repo_or_url.includes("{depotid}") &&
      source.repo_or_url.includes("{manifestid}"));
  if (isHydrator) {
    console.log(
      `SKIP ---     -ms hydrator ${source.id} (needs a real depot/manifest pair)`,
    );
    continue;
  }
  const isKeyLua = source.adapter === "key_lua";
  const isSteamCdn = source.adapter === "steam_cdn";
  const isGenericBundle =
    !isKeyLua &&
    !isSteamCdn &&
    !source.repo_or_url.includes("{depotid}") &&
    !source.repo_or_url.includes("{manifestid}");
  const targets = isKeyLua || isSteamCdn || !isGenericBundle ? [0] : sampleApps;
  for (const appId of targets) {
    const url = probeUrl(source, appId || sampleApps[0]);
    const headers = buildHeaders(source, Boolean(source.api_key));
    const result = await timedFetch(url, { method: "HEAD", headers });
    const ok = result.status >= 200 && result.status < 400;
    if (!ok && source.enabled !== false) failures += 1;
    const label = appId
      ? `app ${appId}`
      : source.adapter === "key_lua"
        ? "index"
        : "endpoint";
    const length = result.contentLength ? ` len=${result.contentLength}` : "";
    const error = result.error ? ` error=${result.error}` : "";
    console.log(
      `${ok ? "OK  " : "FAIL"} ${String(result.status).padStart(3)} ${String(result.elapsed).padStart(5)}ms ${(result.contentType || "-").split(";")[0]} ${source.id} (${label})${length}${error}`,
    );
  }
}
console.log(`\n${selected.length} sources audited, ${failures} failure(s).`);
if (args.has("--strict") && failures > 0) process.exitCode = 1;
