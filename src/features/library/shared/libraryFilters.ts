import type { LibraryItem } from "@shared/types/index.ts";

export type LibraryFilterKey = "all" | "with_dlc";
export type LibrarySortKey = "name" | "appid" | "dlc";

const NAME_COLLATOR = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});

interface IndexedEntry {
  item: LibraryItem;
  searchKey: string;
  hasDlc: boolean;
}

interface CachedLibraryIndex {
  byName?: IndexedEntry[];
  byAppId?: IndexedEntry[];
  byDlc?: IndexedEntry[];
  base: IndexedEntry[];
}

const INDEX_CACHE = new WeakMap<LibraryItem[], CachedLibraryIndex>();

function getCache(items: LibraryItem[]): CachedLibraryIndex {
  let cached = INDEX_CACHE.get(items);
  if (!cached) {
    cached = {
      base: items.map((item) => ({
        item,
        searchKey: `${item.name.toLowerCase()}\0${item.app_id}`,
        hasDlc: item.installed_dlc_ids.length > 0,
      })),
    };
    INDEX_CACHE.set(items, cached);
  }
  return cached;
}

function getSortedEntries(
  cache: CachedLibraryIndex,
  sortBy: LibrarySortKey,
): IndexedEntry[] {
  if (sortBy === "appid") {
    if (!cache.byAppId) {
      cache.byAppId = [...cache.base].sort(
        (a, b) => a.item.app_id - b.item.app_id,
      );
    }
    return cache.byAppId;
  }
  if (sortBy === "dlc") {
    if (!cache.byDlc) {
      cache.byDlc = [...cache.base].sort(
        (a, b) =>
          b.item.installed_dlc_ids.length - a.item.installed_dlc_ids.length ||
          NAME_COLLATOR.compare(a.item.name, b.item.name),
      );
    }
    return cache.byDlc;
  }
  if (!cache.byName) {
    cache.byName = [...cache.base].sort((a, b) =>
      NAME_COLLATOR.compare(a.item.name, b.item.name),
    );
  }
  return cache.byName;
}

/**
 * O(N) zero-sort filtering over lazily pre-sorted snapshot arrays cached in a
 * WeakMap so repeated keystrokes never re-invoke Intl.Collator or Array.sort.
 */
export function filterAndSortLibrary(
  items: LibraryItem[],
  options: {
    query: string;
    filterBy: LibraryFilterKey;
    sortBy: LibrarySortKey;
  },
): LibraryItem[] {
  const q = options.query.trim().toLowerCase();
  const sorted = getSortedEntries(getCache(items), options.sortBy);

  if (!q && options.filterBy === "all") {
    const out = new Array<LibraryItem>(sorted.length);
    for (let i = 0; i < sorted.length; i++) out[i] = sorted[i].item;
    return out;
  }

  const filtered: LibraryItem[] = [];
  for (let i = 0; i < sorted.length; i++) {
    const entry = sorted[i];
    if (options.filterBy === "with_dlc" && !entry.hasDlc) continue;
    if (q && !entry.searchKey.includes(q)) continue;
    filtered.push(entry.item);
  }
  return filtered;
}
