export type SmartQueryResult =
  | { kind: "empty" }
  | {
      kind: "appid";
      appId: number;
      source: "id" | "steam-url" | "steam-uri" | "steamdb";
    }
  | { kind: "keyword"; keyword: string };

const PATTERNS: ReadonlyArray<{
  source: "steam-url" | "steam-uri" | "steamdb";
  regex: RegExp;
}> = [
  { source: "steam-url", regex: /store\.steampowered\.com\/app\/(\d+)/i },
  {
    source: "steam-uri",
    regex: /steam:\/\/(?:run|install|store|rungameid)\/(\d+)/i,
  },
  { source: "steamdb", regex: /steamdb\.info\/app\/(\d+)/i },
];

export { steamHeaderUrl } from "./urls.ts";

export function parseSmartQuery(raw: string): SmartQueryResult {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { kind: "empty" };
  }

  if (/^\d+$/.test(trimmed)) {
    const appId = Number.parseInt(trimmed, 10);
    if (Number.isSafeInteger(appId) && appId > 0) {
      return { kind: "appid", appId, source: "id" };
    }
  }

  for (const { source, regex } of PATTERNS) {
    const match = trimmed.match(regex);
    if (match?.[1]) {
      const appId = Number.parseInt(match[1], 10);
      if (Number.isSafeInteger(appId) && appId > 0) {
        return { kind: "appid", appId, source };
      }
    }
  }

  return { kind: "keyword", keyword: trimmed };
}

export function extractSmartAppId(raw: string): number | null {
  const parsed = parseSmartQuery(raw);
  return parsed.kind === "appid" ? parsed.appId : null;
}
