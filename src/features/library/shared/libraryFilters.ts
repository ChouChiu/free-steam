import type { LibraryItem } from "@shared/types/index.ts";

export type LibraryFilterKey = "all" | "with_dlc";
export type LibrarySortKey = "name" | "appid" | "dlc";

const COLLATOR = new Intl.Collator(undefined, {
  sensitivity: "base",
  numeric: true,
});

interface IndexedEntry {
  item: LibraryItem;
  searchKey: string;
  hasDlc: boolean;
}

interface SortBucket {
  entries: IndexedEntry[];
  items: LibraryItem[];
}

interface LibraryIndex {
  base: IndexedEntry[];
  sorted: Partial<Record<LibrarySortKey, SortBucket>>;
}

const INDEX_CACHE = new WeakMap<LibraryItem[], LibraryIndex>();

const COMPARATORS: Record<
  LibrarySortKey,
  (a: IndexedEntry, b: IndexedEntry) => number
> = {
  appid: (a, b) => a.item.app_id - b.item.app_id,
  dlc: (a, b) =>
    b.item.installed_dlc_ids.length - a.item.installed_dlc_ids.length ||
    COLLATOR.compare(a.item.name, b.item.name),
  name: (a, b) => COLLATOR.compare(a.item.name, b.item.name),
};

export function filterAndSortLibrary(
  items: LibraryItem[],
  options: {
    query: string;
    filterBy: LibraryFilterKey;
    sortBy: LibrarySortKey;
  },
): LibraryItem[] {
  let index = INDEX_CACHE.get(items);
  if (!index) {
    const base = new Array<IndexedEntry>(items.length);
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      base[i] = {
        item,
        searchKey: `${item.name.toLowerCase()}\0${item.app_id}`,
        hasDlc: item.installed_dlc_ids.length > 0,
      };
    }
    index = { base, sorted: {} };
    INDEX_CACHE.set(items, index);
  }

  let bucket = index.sorted[options.sortBy];
  if (!bucket) {
    const entries = [...index.base].sort(COMPARATORS[options.sortBy]);
    const sortedItems = new Array<LibraryItem>(entries.length);
    for (let i = 0; i < entries.length; i++) sortedItems[i] = entries[i].item;
    bucket = { entries, items: sortedItems };
    index.sorted[options.sortBy] = bucket;
  }

  const query = options.query.trim().toLowerCase();
  const requireDlc = options.filterBy === "with_dlc";
  if (!query && !requireDlc) return bucket.items;

  const out: LibraryItem[] = [];
  const { entries } = bucket;
  const len = entries.length;
  if (requireDlc && query) {
    for (let i = 0; i < len; i++) {
      const entry = entries[i];
      if (entry.hasDlc && entry.searchKey.includes(query)) out.push(entry.item);
    }
  } else if (requireDlc) {
    for (let i = 0; i < len; i++) {
      const entry = entries[i];
      if (entry.hasDlc) out.push(entry.item);
    }
  } else {
    for (let i = 0; i < len; i++) {
      const entry = entries[i];
      if (entry.searchKey.includes(query)) out.push(entry.item);
    }
  }
  return out;
}
