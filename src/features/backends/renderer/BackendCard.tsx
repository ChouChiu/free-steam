import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CategoryIcon,
  CopyActionIcon,
  ExternalLinkBadge,
  Row,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import type {
  BackendId,
  BackendPlatform,
  BackendStatus,
  BackendUpdateInfo,
} from "@shared/types/index.ts";
import {
  IconCheck,
  IconDownload,
  IconInfoCircle,
  IconRefresh,
  IconServer,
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
  const iconAccent = isActive ? "brand" : backend.ready ? "teal" : "orange";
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

  return (
    <M.Card
      p="md"
      h="100%"
      className={`${classes.card} ${isActive ? classes.active : ""}`}
    >
      <M.Stack gap="sm" h="100%" justify="space-between">
        <M.Stack gap="xs">
          <M.Group justify="space-between" gap="xs">
            <Row miw={0} flex={1}>
              <CategoryIcon
                icon={IconServer}
                color={iconAccent}
                size={26}
                iconSize={14}
              />
              <M.Text fw={600} size="sm" lineClamp={1} c={BRIGHT_TEXT}>
                {backend.display_name}
              </M.Text>
            </Row>
            <Row gap={6} className={classes.noShrink}>
              {isActive && (
                <StatusBadge
                  variant="filled"
                  color="brand"
                  leftSection={<AppIcon icon={IconCheck} size={10} />}
                >
                  {t.backendsActive}
                </StatusBadge>
              )}
              <StatusBadge color="gray">
                {PLATFORM_LABELS[backend.platform]}
              </StatusBadge>
              <StatusBadge
                variant="dot"
                color={backend.ready ? "teal" : "yellow"}
              >
                {backend.ready ? t.backendsReady : t.backendsNotReady}
              </StatusBadge>
            </Row>
          </M.Group>

          <M.Group gap={6}>
            <StatusBadge variant="default">
              {t.backendsLocalVersion}:{" "}
              {backend.local_version ??
                (backend.installed ? "unknown" : t.backendsNotInstalled)}
            </StatusBadge>
            {updateInfo?.error ? (
              <M.Tooltip label={updateInfo.error}>
                <StatusBadge color="red">
                  {updateInfo.error.slice(0, 26)}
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
            {repoLink && (
              <M.Tooltip label={repoLink.tooltip}>
                <ExternalLinkBadge
                  href={repoLink.href}
                  size="xs"
                  variant="outline"
                  color="gray"
                >
                  {repoLink.label}
                </ExternalLinkBadge>
              </M.Tooltip>
            )}
          </M.Group>

          <M.Text size="xs" fw={500}>
            {backend.summary}
          </M.Text>
          {backend.details && (
            <M.Text size="xs" className="selectable">
              {backend.details}
            </M.Text>
          )}
          {!backend.ready && backend.install_hint && (
            <M.Alert
              variant="outline"
              color="yellow"
              p="xs"
              icon={<AppIcon icon={IconInfoCircle} />}
            >
              <Split align="flex-start">
                <M.Text size="xs" className="selectable" flex={1} miw={0}>
                  {backend.install_hint}
                </M.Text>
                <CopyActionIcon
                  value={backend.install_hint}
                  label={t.backendsCopyHint}
                  copiedLabel={t.backendsHintCopied}
                />
              </Split>
            </M.Alert>
          )}
        </M.Stack>

        <M.Stack gap="xs">
          <M.Divider />
          <M.Group justify="space-between" gap="xs">
            <Row gap={6}>
              {backend.upstream_repo && (
                <ActionButton
                  secondary
                  size="xs"
                  icon={IconRefresh}
                  iconSize={13}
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
                  iconSize={13}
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
