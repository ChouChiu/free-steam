import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  Row,
  Split,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { useHealthReportQuery } from "@shared/renderer/queries";
import { useShellStore } from "@shared/renderer/state";
import type { HealthIssue } from "@shared/types/index.ts";
import { IconAlertTriangle } from "@tabler/icons-react";
import { useEffect, useState } from "react";

export function HealthBanner() {
  const t = useI18n();
  const issues = useHealthReportQuery().data?.issues ?? [];
  const activePage = useShellStore((state) => state.activePage);
  const setActivePage = useShellStore((state) => state.setActivePage);

  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const [snapshot, setSnapshot] = useState<{
    issue: HealthIssue;
    total: number;
  } | null>(null);

  const issueSignature = issues
    .map((issue) => `${issue.kind}:${issue.detail}`)
    .join("|");
  const primaryIssue = issues[0] ?? null;
  const visible =
    primaryIssue !== null &&
    dismissedKey !== issueSignature &&
    activePage !== primaryIssue.target_page;

  useEffect(() => {
    if (visible && primaryIssue) {
      setSnapshot({ issue: primaryIssue, total: issues.length });
    }
  }, [visible, primaryIssue, issues.length]);

  const displayed =
    visible && primaryIssue
      ? { issue: primaryIssue, total: issues.length }
      : snapshot;

  return (
    <M.Collapse
      expanded={visible}
      transitionDuration={200}
      transitionTimingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
    >
      {displayed && (
        <M.Alert
          role="status"
          aria-live="polite"
          variant="outline"
          color="yellow"
          radius={0}
          py="xs"
          px="md"
          icon={<AppIcon icon={IconAlertTriangle} size={16} />}
        >
          <Split>
            <M.Text size="xs" fw={500} lineClamp={1}>
              {displayed.issue.kind === "steam_not_found"
                ? t.healthSteamMissing
                : displayed.issue.kind === "no_enabled_sources"
                  ? t.healthNoSources
                  : `${t.healthBackendNotReady}: ${displayed.issue.detail}`}
              {displayed.total > 1 ? ` (+${displayed.total - 1})` : ""}
            </M.Text>
            <Row>
              <ActionButton
                secondary
                size="compact-xs"
                onClick={() => setActivePage(displayed.issue.target_page)}
              >
                {t.healthGoFix}
              </ActionButton>
              <M.CloseButton
                size="sm"
                aria-label={t.healthDismiss}
                onClick={() => setDismissedKey(issueSignature)}
              />
            </Row>
          </Split>
        </M.Alert>
      )}
    </M.Collapse>
  );
}
