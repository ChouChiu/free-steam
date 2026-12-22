import type {
  CachedDlc,
  LibraryItem,
  StoreGameDetail,
} from "@shared/types/index.ts";

export const setsEqual = (a: number[], b: number[]) => {
  if (a.length !== b.length) return false;
  const s = new Set(a);
  return b.every((x) => s.has(x));
};
export function mergeDlcs(
  lib: LibraryItem | null,
  det: StoreGameDetail | null,
): CachedDlc[] {
  const m = new Map<number, CachedDlc>();
  for (const d of [...(lib?.known_dlcs ?? []), ...(det?.dlcs ?? [])])
    m.set(d.app_id, d);
  for (const id of lib?.installed_dlc_ids ?? [])
    if (!m.has(id)) m.set(id, { app_id: id, name: `DLC ${id}` });
  return [...m.values()].sort((a, b) => a.app_id - b.app_id);
}
