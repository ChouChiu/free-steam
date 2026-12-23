import { libraryKeys } from "@shared/renderer/lib/query";
import { create } from "zustand";
import { persist } from "zustand/middleware";

export {
  useBatchUninstallGamesMutation,
  useCompleteDlcsMutation,
  useLibraryCount,
  useLibraryQuery,
  useUninstallGameMutation,
  useUpdateDlcsMutation,
} from "@shared/renderer/queries";
export { LibraryPage } from "./LibraryPage";
export { libraryKeys };

export type LibraryViewMode = "grid" | "list";
export type LibrarySortKey = "name" | "appid" | "dlc";
export type LibraryFilterKey = "all" | "with_dlc";

export const useLibraryStore = create<{
  viewMode: LibraryViewMode;
  sortBy: LibrarySortKey;
  filterBy: LibraryFilterKey;
  setViewMode: (viewMode: LibraryViewMode) => void;
  setSortBy: (sortBy: LibrarySortKey) => void;
  setFilterBy: (filterBy: LibraryFilterKey) => void;
}>()(
  persist(
    (set) => ({
      viewMode: "grid",
      sortBy: "name",
      filterBy: "all",
      setViewMode: (viewMode) => set({ viewMode }),
      setSortBy: (sortBy) => set({ sortBy }),
      setFilterBy: (filterBy) => set({ filterBy }),
    }),
    { name: "free-steam-library-prefs" },
  ),
);
