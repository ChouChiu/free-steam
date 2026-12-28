import "@mantine/core/styles/Progress.css";
import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  Row,
  SECONDARY_TEXT,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { type I18nDict, useI18n } from "@shared/renderer/i18n";
import { openExternalLink } from "@shared/renderer/lib/utils";
import type { AppUpdateFallbackReason } from "@shared/types/index.ts";
import {
  IconCheck,
  IconDownload,
  IconExternalLink,
  IconRefresh,
  IconRotateClockwise,
} from "@tabler/icons-react";
import {
  useApplyAppUpdateMutation,
  useAppUpdateStateQuery,
  useCheckAppUpdateMutation,
  useDownloadAppUpdateMutation,
} from "./queries";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(kb < 100 ? 1 : 0)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

function getFallbackReasonText(
  reason: AppUpdateFallbackReason | null,
  t: I18nDict,
): string | null {
  switch (reason) {
    case "electron_mismatch":
      return t.updaterFallbackElectron;
    case "readonly_install":
      return t.updaterFallbackReadonly;
    case "appimage_readonly":
      return t.updaterFallbackAppImage;
    case "no_incremental_asset":
      return t.updaterFallbackNoAsset;
    case "dev_mode":
      return t.updaterFallbackDev;
    default:
      return null;
  }
}

export function AppUpdateRow() {
  const t = useI18n();
  const { data: state } = useAppUpdateStateQuery();
  const checkUpdate = useCheckAppUpdateMutation();
  const downloadUpdate = useDownloadAppUpdateMutation();
  const applyUpdate = useApplyAppUpdateMutation();

  const status = state?.status ?? "idle";
  const isChecking = status === "checking" || checkUpdate.isPending;
  const isDownloading = status === "downloading" || downloadUpdate.isPending;
  const fallbackHint =
    status === "available" && state?.mode === "full"
      ? getFallbackReasonText(state.fallback_reason, t)
      : null;

  return (
    <M.Stack gap="xs">
      <Split gap="sm">
        <Row gap="xs" wrap="wrap" miw={0}>
          <M.Text size="xs" c={SECONDARY_TEXT}>
            {t.updaterLabel}
          </M.Text>
          {status === "up_to_date" && (
            <StatusBadge
              size="sm"
              variant="outline"
              color="teal"
              leftSection={<AppIcon icon={IconCheck} size={11} />}
            >
              {t.updaterUpToDate}
            </StatusBadge>
          )}
          {status === "available" && state?.latest_version && (
            <>
              <StatusBadge size="sm" variant="outline" color="brand">
                v{state.latest_version}
              </StatusBadge>
              <StatusBadge
                size="sm"
                variant="default"
                color={state.mode === "incremental" ? "teal" : "yellow"}
              >
                {state.mode === "incremental"
                  ? t.updaterIncrementalBadge
                  : t.updaterFullBadge}
              </StatusBadge>
            </>
          )}
          {status === "downloaded" && state?.latest_version && (
            <StatusBadge
              size="sm"
              variant="outline"
              color="teal"
              leftSection={<AppIcon icon={IconCheck} size={11} />}
            >
              {t.updaterReady} (v{state.latest_version})
            </StatusBadge>
          )}
          {status === "error" && state?.error && (
            <M.Text size="xs" c="red" lineClamp={1}>
              {state.error}
            </M.Text>
          )}
        </Row>

        <Row gap="xs">
          {status === "available" && state?.mode === "incremental" && (
            <ActionButton
              size="compact-xs"
              icon={IconDownload}
              iconSize={12}
              loading={isDownloading}
              onClick={() => downloadUpdate.mutate()}
            >
              {state.total_bytes
                ? `${t.updaterDownload} (${formatBytes(state.total_bytes)})`
                : t.updaterDownload}
            </ActionButton>
          )}

          {status === "available" &&
            state?.mode === "full" &&
            state.release_url && (
              <ActionButton
                size="compact-xs"
                icon={IconExternalLink}
                iconSize={12}
                onClick={() => {
                  if (state.release_url) openExternalLink(state.release_url);
                }}
              >
                {t.updaterOpenRelease}
              </ActionButton>
            )}

          {status === "downloaded" && (
            <ActionButton
              size="compact-xs"
              color="teal"
              icon={IconRotateClockwise}
              iconSize={12}
              loading={applyUpdate.isPending}
              onClick={() => applyUpdate.mutate()}
            >
              {t.updaterApplyRestart}
            </ActionButton>
          )}

          {!isDownloading && status !== "downloaded" && (
            <ActionButton
              secondary
              size="compact-xs"
              icon={IconRefresh}
              iconSize={12}
              loading={isChecking}
              onClick={() => checkUpdate.mutate()}
            >
              {isChecking ? t.updaterChecking : t.updaterCheck}
            </ActionButton>
          )}
        </Row>
      </Split>

      {isDownloading && state && (
        <M.Stack gap={4}>
          <M.Progress
            value={state.progress}
            size="sm"
            animated={state.progress < 100}
            aria-label={t.updaterDownloading}
          />
          <Split>
            <M.Text size="xs" c={SECONDARY_TEXT}>
              {t.updaterDownloading}
            </M.Text>
            <M.Text size="xs" ff="monospace" c={SECONDARY_TEXT}>
              {state.total_bytes
                ? `${formatBytes(state.download_bytes)} / ${formatBytes(state.total_bytes)} (${state.progress}%)`
                : `${state.progress}%`}
            </M.Text>
          </Split>
        </M.Stack>
      )}

      {fallbackHint && (
        <M.Text size="xs" c={SECONDARY_TEXT}>
          {fallbackHint}
        </M.Text>
      )}
    </M.Stack>
  );
}
