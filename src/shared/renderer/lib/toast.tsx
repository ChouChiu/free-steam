import { Button, Group, Text } from "@mantine/core";
import { notifications } from "@mantine/notifications";
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconCheck,
  IconInfoCircle,
} from "@tabler/icons-react";
import type { ReactNode } from "react";

export type ToastKind = "success" | "info" | "warning" | "error";

const DEFAULT_META: Record<ToastKind, { color: string; icon: ReactNode }> = {
  success: {
    color: "teal",
    icon: <IconCheck size={16} aria-hidden="true" />,
  },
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
};

export function showToast(
  kind: ToastKind,
  message: ReactNode,
  action?: { label: string; onClick: () => void },
) {
  const meta = DEFAULT_META[kind];
  const id = action ? crypto.randomUUID() : undefined;
  notifications.show({
    id,
    color: meta.color,
    icon: meta.icon,
    message: action ? (
      <Group justify="space-between" gap="xs" wrap="nowrap">
        <Text size="sm" flex={1}>
          {message}
        </Text>
        <Button
          size="compact-xs"
          variant="default"
          onClick={() => {
            if (id) notifications.hide(id);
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

export function showErrorToast(prefix: string, err: unknown) {
  showToast("error", `${prefix}: ${String(err)}`);
}
