import { useHealthReportQuery } from "@features/settings/renderer";
import {
  Alert,
  Button,
  CloseButton,
  Collapse,
  Group,
  Text,
} from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import type { HealthIssue } from "@shared/types/index.ts";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useEffect, useState } from "react";
import { useShellStore } from "./store";

interface BannerSnapshot {
  first: HealthIssue;
  total: number;
}

export function HealthBanner() {
  const t = useI18n();
  const { data: healthReport } = useHealthReportQuery();
  const activePage = useShellStore((s) => s.activePage);
  const setActivePage = useShellStore((s) => s.setActivePage);
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<BannerSnapshot | null>(null);

  const issues = healthReport?.issues ?? [];
  const issueKey = issues.map((i) => `${i.kind}:${i.detail}`).join("|");
  const first = issues[0] ?? null;
  const visible =
    first !== null &&
    dismissedKey !== issueKey &&
    activePage !== first.target_page;

  useEffect(() => {
    if (visible && first) {
      setSnapshot({ first, total: issues.length });
    }
  }, [visible, first, issues.length]);

  const shown = visible && first ? { first, total: issues.length } : snapshot;

  const labelFor = (issue: HealthIssue): string => {
    switch (issue.kind) {
      case "steam_not_found":
        return t.healthSteamMissing;
      case "backend_not_ready":
        return `${t.healthBackendNotReady}: ${issue.detail}`;
      case "no_enabled_sources":
        return t.healthNoSources;
    }
  };

  return (
    <Collapse
      expanded={visible}
      transitionDuration={200}
      transitionTimingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
    >
      {shown ? (
        <Alert
          role="status"
          aria-live="polite"
          variant="outline"
          color="yellow"
          radius={0}
          py="xs"
          px="md"
          icon={<IconAlertTriangle size={16} aria-hidden="true" />}
        >
          <Group justify="space-between" wrap="nowrap">
            <Text size="xs" fw={500} lineClamp={1}>
              {labelFor(shown.first)}
              {shown.total > 1 ? ` (+${shown.total - 1})` : ""}
            </Text>
            <Group gap="xs" wrap="nowrap">
              <Button
                size="compact-xs"
                variant="default"
                onClick={() => setActivePage(shown.first.target_page)}
              >
                {t.healthGoFix}
              </Button>
              <CloseButton
                size="sm"
                aria-label={t.healthDismiss}
                onClick={() => setDismissedKey(issueKey)}
              />
            </Group>
          </Group>
        </Alert>
      ) : null}
    </Collapse>
  );
}
