import type { I18nKey } from "@shared/renderer/i18n";
import type { AppPage } from "@shared/types/index.ts";
import {
  IconBooks,
  IconChecklist,
  IconCompass,
  IconServer,
  IconSettings,
  IconWorld,
} from "@tabler/icons-react";

export { useShellStore } from "@shared/renderer/state";
export { HealthBanner } from "./HealthBanner";
export { Sidebar } from "./Sidebar";
export { StatusFooter } from "./StatusFooter";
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
