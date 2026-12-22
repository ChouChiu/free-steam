import { Button, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import type { AppPage } from "@shared/types/index.ts";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import { flushSync } from "react-dom";
import { create } from "zustand";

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

export const iconColor = (name: CategoryColorName) =>
  `var(--mantine-color-${name}-text)`;

export const PAGE_ICON_COLOR: Record<AppPage, CategoryColorName> = {
  library: "blue",
  discover: "cyan",
  tasks: "violet",
  sources: "teal",
  backends: "orange",
  settings: "indigo",
};

export function formatShortcut(key: string): string {
  const isApplePlatform =
    typeof navigator !== "undefined" &&
    /mac|iphone|ipad|ipod/i.test(navigator.platform || navigator.userAgent);
  return isApplePlatform ? `⌘${key}` : `Ctrl+${key}`;
}

export async function openExternalLink(
  url: string,
  event?: { preventDefault(): void },
): Promise<void> {
  event?.preventDefault();
  if (window.api?.system?.openExternalUrl) {
    await window.api.system.openExternalUrl(url);
    return;
  }
  window.open(url, "_blank", "noopener,noreferrer");
}

export function withViewTransition(update: () => void): void {
  const doc =
    typeof document !== "undefined"
      ? (document as Document & {
          startViewTransition?: (cb: () => void) => unknown;
        })
      : null;

  const prefersReducedMotion =
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const isElectronLinux =
    typeof navigator !== "undefined" &&
    navigator.userAgent.includes("Electron") &&
    navigator.userAgent.includes("Linux");

  if (!doc?.startViewTransition || prefersReducedMotion || isElectronLinux) {
    update();
    return;
  }
  doc.startViewTransition(() => flushSync(update));
}

export const useSystemAccentStore = create<{
  accentHex: string | null;
  setAccentHex: (hex: string | null) => void;
}>((set) => ({
  accentHex: null,
  setAccentHex: (accentHex) => set({ accentHex }),
}));

const TOAST_PRESETS = {
  success: { color: "teal", icon: <IconCheck size={16} aria-hidden="true" /> },
  info: {
    color: "brand",
    icon: <IconInfoCircle size={16} aria-hidden="true" />,
  },
  warning: {
    color: "orange",
    icon: <IconAlertTriangle size={16} aria-hidden="true" />,
  },
  error: {
    color: "red",
    icon: <IconAlertCircle size={16} aria-hidden="true" />,
  },
} as const;

export type ToastKind = keyof typeof TOAST_PRESETS;

export function showToast(
  kind: ToastKind,
  message: ReactNode,
  action?: { label: string; onClick: () => void },
): void {
  const notificationId = action ? crypto.randomUUID() : undefined;
  notifications.show({
    id: notificationId,
    ...TOAST_PRESETS[kind],
    message: action ? (
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Text size="sm" flex={1}>
          {message}
        </Text>
        <Button
          size="compact-xs"
          variant="default"
          onClick={() => {
            if (notificationId) notifications.hide(notificationId);
            action.onClick();
          }}
        >
          {action.label}
        </Button>
      </Group>
    ) : (
      message
    ),
  });
}

export function showErrorToast(prefix: string, error: unknown): void {
  showToast("error", `${prefix}: ${String(error)}`);
}
