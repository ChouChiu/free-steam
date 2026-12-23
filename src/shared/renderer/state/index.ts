import { withViewTransition } from "@shared/renderer/lib/utils";
import type { AppPage, StoreGameSummary } from "@shared/types/index.ts";
import { create } from "zustand";

export const useShellStore = create<{
  activePage: AppPage;
  mobileNavOpened: boolean;
  spotlightMounted: boolean;
  spotlightOpenSeq: number;
  setActivePage: (page: AppPage) => void;
  toggleMobileNav: () => void;
  setMobileNavOpened: (opened: boolean) => void;
  openSpotlight: () => void;
}>((set) => ({
  activePage: "library",
  mobileNavOpened: false,
  spotlightMounted: false,
  spotlightOpenSeq: 0,
  setActivePage: (activePage) =>
    withViewTransition(() => set({ activePage, mobileNavOpened: false })),
  toggleMobileNav: () =>
    set((state) => ({ mobileNavOpened: !state.mobileNavOpened })),
  setMobileNavOpened: (mobileNavOpened) => set({ mobileNavOpened }),
  openSpotlight: () =>
    set((state) => ({
      spotlightMounted: true,
      spotlightOpenSeq: state.spotlightOpenSeq + 1,
    })),
}));

export const useInspectorStore = create<{
  selectedAppId: number | null;
  selectedSeed: StoreGameSummary | null;
  inspectorOpen: boolean;
  selectGame: (appId: number, seed?: StoreGameSummary | null) => void;
  closeInspector: () => void;
}>((set) => ({
  selectedAppId: null,
  selectedSeed: null,
  inspectorOpen: false,
  selectGame: (selectedAppId, selectedSeed = null) =>
    withViewTransition(() =>
      set({ selectedAppId, selectedSeed, inspectorOpen: true }),
    ),
  closeInspector: () => withViewTransition(() => set({ inspectorOpen: false })),
}));

export const usePackagesStore = create<{
  mode: "import" | "export" | null;
  initialPath: string | null;
  exportAppIds: number[];
  openImportWizard: (initialPath?: string | null) => void;
  openExportWizard: (appIds?: number[]) => void;
  closeWizard: () => void;
}>((set) => ({
  mode: null,
  initialPath: null,
  exportAppIds: [],
  openImportWizard: (initialPath = null) =>
    set({ mode: "import", initialPath, exportAppIds: [] }),
  openExportWizard: (exportAppIds = []) =>
    set({ mode: "export", initialPath: null, exportAppIds }),
  closeWizard: () => set({ mode: null, initialPath: null }),
}));
