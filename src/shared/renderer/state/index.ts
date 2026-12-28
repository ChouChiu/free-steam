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

type WizardRequest = {
  id: number;
  mode: "import" | "export";
  initialPath: string | null;
  exportAppIds: number[];
};

export const usePackagesStore = create<{
  wizard: WizardRequest | null;
  wizardOpened: boolean;
  wizardSequence: number;
  openImportWizard: (initialPath?: string | null) => void;
  openExportWizard: (appIds?: number[]) => void;
  closeWizard: (id: number) => void;
  finishWizardExit: (id: number) => void;
}>((set) => ({
  wizard: null,
  wizardOpened: false,
  wizardSequence: 0,
  openImportWizard: (initialPath = null) =>
    set(({ wizardSequence: previous }) => ({
      wizard: {
        id: previous + 1,
        mode: "import",
        initialPath,
        exportAppIds: [],
      },
      wizardOpened: true,
      wizardSequence: previous + 1,
    })),
  openExportWizard: (exportAppIds = []) =>
    set(({ wizardSequence: previous }) => ({
      wizard: {
        id: previous + 1,
        mode: "export",
        initialPath: null,
        exportAppIds,
      },
      wizardOpened: true,
      wizardSequence: previous + 1,
    })),
  closeWizard: (id) =>
    set((state) =>
      state.wizard?.id === id && state.wizardOpened
        ? { wizardOpened: false }
        : state,
    ),
  finishWizardExit: (id) =>
    set((state) =>
      state.wizard?.id === id && !state.wizardOpened ? { wizard: null } : state,
    ),
}));
