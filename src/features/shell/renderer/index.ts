import type { I18nKey } from "@shared/renderer/i18n";
import { withViewTransition } from "@shared/renderer/lib/utils";
import type { AppPage } from "@shared/types/index.ts";
import {
  IconBooks,
  IconChecklist,
  IconCompass,
  IconServer,
  IconSettings,
  IconWorld,
} from "@tabler/icons-react";
import { create } from "zustand";

export { AppShellLayout } from "./AppShellLayout";
export { useDesktopEvents } from "./useDesktopEvents";

export interface NavItem {
  page: AppPage;
  labelKey: I18nKey;
  icon: typeof IconBooks;
  shortcut: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { page: "library", labelKey: "navLibrary", icon: IconBooks, shortcut: "1" },
  {
    page: "discover",
    labelKey: "navDiscover",
    icon: IconCompass,
    shortcut: "2",
  },
  { page: "tasks", labelKey: "navTasks", icon: IconChecklist, shortcut: "3" },
  { page: "sources", labelKey: "navSources", icon: IconWorld, shortcut: "4" },
  {
    page: "backends",
    labelKey: "navBackends",
    icon: IconServer,
    shortcut: "5",
  },
  {
    page: "settings",
    labelKey: "navSettings",
    icon: IconSettings,
    shortcut: "6",
  },
];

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
