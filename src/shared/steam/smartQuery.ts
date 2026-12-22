export const steamHeaderUrl = (id: number) =>
  `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${id}/header.jpg`;
export type SmartQueryResult =
  | { kind: "empty" }
  | {
      kind: "appid";
      appId: number;
      source: "id" | "steam-url" | "steam-uri" | "steamdb";
    }
  | { kind: "keyword"; keyword: string };
const PS = [
  ["id", /^(\d+)$/],
  ["steam-url", /store\.steampowered\.com\/app\/(\d+)/i],
  ["steam-uri", /steam:\/\/(?:run|install|store|rungameid)\/(\d+)/i],
  ["steamdb", /steamdb\.info\/app\/(\d+)/i],
] as const;
export function parseSmartQuery(raw: string): SmartQueryResult {
  const s = raw.trim();
  if (!s) return { kind: "empty" };
  for (const [source, re] of PS) {
    const m = s.match(re);
    const id = m?.[1] ? Number.parseInt(m[1], 10) : 0;
    if (Number.isSafeInteger(id) && id > 0)
      return { kind: "appid", appId: id, source };
  }
  return { kind: "keyword", keyword: s };
}
export const extractSmartAppId = (raw: string) => {
  const p = parseSmartQuery(raw);
  return p.kind === "appid" ? p.appId : null;
};
