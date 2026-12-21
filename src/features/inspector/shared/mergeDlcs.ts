import type {
  CachedDlc,
  LibraryItem,
  StoreGameDetail,
} from "@shared/types/index.ts";

export function setsEqual(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((id) => setA.has(id));
}

export function mergeDlcs(
  libraryItem: LibraryItem | null,
  detail: StoreGameDetail | null,
): CachedDlc[] {
  const map = new Map<number, CachedDlc>();
  for (const d of libraryItem?.known_dlcs ?? []) {
    map.set(d.app_id, d);
  }
  for (const d of detail?.dlcs ?? []) {
    map.set(d.app_id, d);
  }
  for (const id of libraryItem?.installed_dlc_ids ?? []) {
    if (!map.has(id)) {
      map.set(id, { app_id: id, name: `DLC ${id}` });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.app_id - b.app_id);
}
