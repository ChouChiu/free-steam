import * as M from "@mantine/core";
import { notifications } from "@mantine/notifications";
import { SECONDARY_TEXT } from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { useShellStore } from "@shared/renderer/state";
import { useEffect, useRef } from "react";
import { useAppUpdateStateQuery } from "./queries";

export function useUpdateNotifier(): void {
  const t = useI18n();
  const setActivePage = useShellStore((state) => state.setActivePage);
  const { data: state } = useAppUpdateStateQuery();
  const notifiedVersionRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      state?.status !== "available" ||
      !state.latest_version ||
      notifiedVersionRef.current === state.latest_version
    ) {
      return;
    }
    notifiedVersionRef.current = state.latest_version;
    const id = `app-update-${state.latest_version}`;
    notifications.show({
      id,
      color: "brand",
      autoClose: 6000,
      title: `${t.updaterToastTitle} v${state.latest_version}`,
      message: (
        <M.Group justify="space-between" align="center" gap="xs" mt={4}>
          <M.Text size="xs" c={SECONDARY_TEXT}>
            {state.mode === "incremental"
              ? t.updaterIncrementalBadge
              : t.updaterFullBadge}
          </M.Text>
          <M.Button
            size="compact-xs"
            variant="default"
            onClick={() => {
              notifications.hide(id);
              setActivePage("settings");
            }}
          >
            {t.updaterToastAction}
          </M.Button>
        </M.Group>
      ),
    });
  }, [
    setActivePage,
    state?.latest_version,
    state?.mode,
    state?.status,
    t.updaterFullBadge,
    t.updaterIncrementalBadge,
    t.updaterToastAction,
    t.updaterToastTitle,
  ]);
}
