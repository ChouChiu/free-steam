import type { LibraryItem } from "@shared/types/index.ts";

export type LibraryFilterKey = "all" | "with_dlc";
export type LibrarySortKey = "name" | "appid" | "dlc";
const COL = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});
type E = { i: LibraryItem; k: string };
const WC = new WeakMap<
  LibraryItem[],
  Partial<Record<LibrarySortKey, E[]>> & { base: E[] }
>();
const CMP: Record<LibrarySortKey, (a: E, b: E) => number> = {
  appid: (a, b) => a.i.app_id - b.i.app_id,
  dlc: (a, b) =>
    b.i.installed_dlc_ids.length - a.i.installed_dlc_ids.length ||
    COL.compare(a.i.name, b.i.name),
  name: (a, b) => COL.compare(a.i.name, b.i.name),
};
export function filterAndSortLibrary(
  items: LibraryItem[],
  o: { query: string; filterBy: LibraryFilterKey; sortBy: LibrarySortKey },
): LibraryItem[] {
  let c = WC.get(items);
  if (!c) {
    c = {
      base: items.map((i) => ({
        i,
        k: `${i.name.toLowerCase()}\0${i.app_id}`,
      })),
    };
    WC.set(items, c);
  }
  let s = c[o.sortBy];
  if (!s) {
    s = [...c.base].sort(CMP[o.sortBy]);
    c[o.sortBy] = s;
  }
  const q = o.query.trim().toLowerCase();
  if (!q && o.filterBy === "all") return s.map((e) => e.i);
  return s
    .filter(
      (e) =>
        (o.filterBy !== "with_dlc" || e.i.installed_dlc_ids.length > 0) &&
        (!q || e.k.includes(q)),
    )
    .map((e) => e.i);
}
