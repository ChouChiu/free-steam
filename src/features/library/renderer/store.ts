import { create } from "zustand";
import { persist } from "zustand/middleware";

export type LibraryViewMode = "grid" | "list";
export type LibrarySortKey = "name" | "appid" | "dlc";
export type LibraryFilterKey = "all" | "with_dlc";

interface LibraryPrefsState {
  viewMode: LibraryViewMode;
  sortBy: LibrarySortKey;
  filterBy: LibraryFilterKey;
  setViewMode: (mode: LibraryViewMode) => void;
  setSortBy: (sort: LibrarySortKey) => void;
  setFilterBy: (filter: LibraryFilterKey) => void;
}

export const useLibraryStore = create<LibraryPrefsState>()(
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
