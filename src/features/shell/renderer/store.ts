import { withViewTransition } from "@shared/renderer/lib/motion";
import type { AppPage } from "@shared/types/index.ts";
import { create } from "zustand";

interface ShellState {
  activePage: AppPage;
  mobileNavOpened: boolean;
  spotlightMounted: boolean;
  spotlightOpenSeq: number;
  setActivePage: (page: AppPage) => void;
  setMobileNavOpened: (opened: boolean) => void;
  toggleMobileNav: () => void;
  openSpotlight: () => void;
}

export const useShellStore = create<ShellState>((set) => ({
  activePage: "library",
  mobileNavOpened: false,
  spotlightMounted: false,
  spotlightOpenSeq: 0,
  setActivePage: (activePage) => {
    withViewTransition(() => {
      set({ activePage, mobileNavOpened: false });
    });
  },
  setMobileNavOpened: (mobileNavOpened) => set({ mobileNavOpened }),
  toggleMobileNav: () =>
    set((state) => ({ mobileNavOpened: !state.mobileNavOpened })),
  openSpotlight: () =>
    set((state) => ({
      spotlightMounted: true,
      spotlightOpenSeq: state.spotlightOpenSeq + 1,
    })),
}));
