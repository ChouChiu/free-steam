import type { AppPage } from "@shared/types/index.ts";

export type CategoryColorName =
  | "brand"
  | "blue"
  | "cyan"
  | "teal"
  | "violet"
  | "grape"
  | "indigo"
  | "orange"
  | "red";

/**
 * Returns the Mantine 10 theme `-text` token for semantic icon coloring inside
 * neutral surfaces/ThemeIcons (accessible in both light and dark color schemes).
 */
export function iconColor(name: CategoryColorName): string {
  return `var(--mantine-color-${name}-text)`;
}

export const PAGE_ICON_COLOR: Record<AppPage, CategoryColorName> = {
  library: "blue",
  discover: "cyan",
  tasks: "violet",
  sources: "teal",
  backends: "orange",
  settings: "indigo",
};
