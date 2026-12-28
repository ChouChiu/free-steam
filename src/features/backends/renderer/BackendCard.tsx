import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CopyActionIcon,
  Row,
  SECONDARY_TEXT,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import { openExternalLink } from "@shared/renderer/lib/utils";
import type {
  BackendId,
  BackendPlatform,
  BackendStatus,
  BackendUpdateInfo,
} from "@shared/types/index.ts";
import {
  IconAlertTriangle,
  IconCheck,
  IconDownload,
  IconExternalLink,
  IconRefresh,
  IconSparkles,
} from "@tabler/icons-react";
import { memo } from "react";
import classes from "./BackendCard.module.css";

const PLATFORM_LABELS: Record<BackendPlatform, string> = {
  linux: "Linux",
  windows: "Windows",
  cross_platform: "Cross-Platform",
};

export interface BackendCardProps {
  backend: BackendStatus;
  isActive: boolean;
  updateInfo?: BackendUpdateInfo;
  isChecking: boolean;
  isActivating: boolean;
  isInstalling: boolean;
  onActivate: (backendId: BackendId) => void;
  onCheckUpdate: (backendId: BackendId) => void;
  onInstall: (backendId: BackendId) => void;
}

export const BackendCard = memo(function BackendCard({
  backend,
  isActive,
  updateInfo,
  isChecking,
  isActivating,
  isInstalling,
  onActivate,
  onCheckUpdate,
  onInstall,
}: BackendCardProps) {
  const t = useI18n();
  const canAutoInstall =
    updateInfo?.can_auto_install ?? backend.can_auto_install;
  const updateTooltip = [
    updateInfo?.published_at,
    updateInfo?.release_notes || updateInfo?.error,
  ]
    .filter(Boolean)
    .join(" · ");
  const installActionLabel = backend.installed
    ? t.backendsUpdate
    : t.backendsInstall;

  const repoLink = updateInfo?.release_url
    ? {
        tooltip: t.backendsOpenRelease,
        href: updateInfo.release_url,
        label: "Release",
      }
    : backend.upstream_repo
      ? {
          tooltip: `https://github.com/${backend.upstream_repo}`,
          href: `https://github.com/${backend.upstream_repo}`,
          label: backend.upstream_repo,
        }
      : null;

  const localVersionText =
    backend.local_version ??
    (backend.installed ? "unknown" : t.backendsNotInstalled);

  return (
    <M.Card
      p="md"
      h="100%"
      className={`${classes.card} ${isActive ? classes.active : ""}`}
    >
      <M.Stack gap="md" h="100%" justify="space-between">
        <M.Stack gap="xs">
          <M.Group justify="space-between" align="flex-start" gap="xs">
            <M.Stack gap={4} miw={0} flex={1}>
              <M.Text fw={600} size="sm" lineClamp={1} c={BRIGHT_TEXT}>
                {backend.display_name}
              </M.Text>
              <M.Group gap="xs" wrap="wrap">
                <M.Text size="xs" ff="monospace" c={SECONDARY_TEXT}>
                  {PLATFORM_LABELS[backend.platform]} · {t.backendsLocalVersion}
                  : {localVersionText}
                </M.Text>
                {repoLink && (
                  <M.Tooltip label={repoLink.tooltip}>
                    <M.Anchor
                      href={repoLink.href}
                      target="_blank"
                      rel="noreferrer"
                      size="xs"
                      ff="monospace"
                      className={classes.repoAnchor}
                      onClick={(event) => {
                        event.stopPropagation();
                        void openExternalLink(repoLink.href, event);
                      }}
                    >
                      {repoLink.label}
                      <AppIcon icon={IconExternalLink} size={11} />
                    </M.Anchor>
                  </M.Tooltip>
                )}
              </M.Group>
            </M.Stack>
            <Row gap={4} className={classes.noShrink}>
              {isActive && (
                <StatusBadge
                  variant="filled"
                  color="brand"
                  leftSection={<AppIcon icon={IconCheck} size={11} />}
                >
                  {t.backendsActive}
                </StatusBadge>
              )}
              <StatusBadge
                variant="outline"
                color={backend.ready ? "teal" : "yellow"}
                leftSection={
                  <AppIcon
                    icon={backend.ready ? IconCheck : IconAlertTriangle}
                    size={11}
                  />
                }
              >
                {backend.ready ? t.backendsReady : t.backendsNotReady}
              </StatusBadge>
            </Row>
          </M.Group>

          {updateInfo?.error ? (
            <M.Tooltip label={updateInfo.error}>
              <StatusBadge
                color="red"
                leftSection={<AppIcon icon={IconAlertTriangle} size={11} />}
              >
                {updateInfo.error.slice(0, 32)}
              </StatusBadge>
            </M.Tooltip>
          ) : updateInfo?.latest_version ? (
            <M.Tooltip
              label={updateTooltip || updateInfo.latest_version}
              multiline
              w={280}
            >
              <StatusBadge
                color={updateInfo.has_update ? "brand" : "teal"}
                leftSection={
                  <AppIcon
                    icon={updateInfo.has_update ? IconSparkles : IconCheck}
                    size={11}
                  />
                }
              >
                {updateInfo.has_update
                  ? `${t.backendsUpdateAvailable}: ${updateInfo.latest_version}`
                  : `${t.backendsUpToDate} (${updateInfo.latest_version})`}
              </StatusBadge>
            </M.Tooltip>
          ) : null}

          <M.Text size="xs" fw={500}>
            {backend.summary}
          </M.Text>
          {backend.details && (
            <M.Text size="xs" c={SECONDARY_TEXT} className="selectable">
              {backend.details}
            </M.Text>
          )}
          {!backend.ready && backend.install_hint && (
            <div className={classes.hintStrip}>
              <Split align="flex-start" gap="xs">
                <M.Text
                  size="xs"
                  ff="monospace"
                  className="selectable"
                  flex={1}
                  miw={0}
                >
                  {backend.install_hint}
                </M.Text>
                <CopyActionIcon
                  value={backend.install_hint}
                  label={t.backendsCopyHint}
                  copiedLabel={t.backendsHintCopied}
                />
              </Split>
            </div>
          )}
        </M.Stack>

        <M.Stack gap="xs">
          <M.Divider />
          <M.Group justify="space-between" gap="xs">
            <Row gap="xs">
              {backend.upstream_repo && (
                <ActionButton
                  secondary
                  size="xs"
                  icon={IconRefresh}
                  iconSize={14}
                  loading={isChecking}
                  onClick={() => onCheckUpdate(backend.id)}
                >
                  {isChecking ? t.backendsChecking : t.backendsCheckUpdate}
                </ActionButton>
              )}
              {canAutoInstall && (
                <ActionButton
                  size="xs"
                  variant={updateInfo?.has_update ? "filled" : "default"}
                  icon={backend.installed ? IconSparkles : IconDownload}
                  iconSize={14}
                  loading={isInstalling}
                  onClick={() =>
                    openConfirmModal({
                      title: t.backendsInstallConfirmTitle,
                      message: `${backend.display_name}${updateInfo?.latest_version ? ` → ${updateInfo.latest_version}` : ""} — ${t.backendsInstallConfirmBody}`,
                      confirmLabel: installActionLabel,
                      cancelLabel: t.inspCancel,
                      onConfirm: () => onInstall(backend.id),
                    })
                  }
                >
                  {installActionLabel}
                </ActionButton>
              )}
            </Row>
            <ActionButton
              secondary
              size="xs"
              icon={isActive ? IconCheck : undefined}
              iconSize={14}
              disabled={isActive}
              loading={isActivating}
              aria-pressed={isActive}
              onClick={() => onActivate(backend.id)}
            >
              {isActive ? t.backendsActive : t.backendsActivate}
            </ActionButton>
          </M.Group>
        </M.Stack>
      </M.Stack>
    </M.Card>
  );
});
