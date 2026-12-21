import {
  ActionIcon,
  Alert,
  Badge,
  Button,
  Card,
  CopyButton,
  Divider,
  Group,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
} from "@mantine/core";
import { modals } from "@mantine/modals";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import { openExternalLink } from "@shared/renderer/lib/desktop";
import type {
  BackendPlatform,
  BackendStatus,
  BackendUpdateInfo,
} from "@shared/types/index.ts";
import {
  IconCheck,
  IconCopy,
  IconDownload,
  IconExternalLink,
  IconInfoCircle,
  IconRefresh,
  IconServer,
  IconSparkles,
} from "@tabler/icons-react";
import { memo } from "react";
import classes from "./BackendCard.module.css";

function platformLabel(platform: BackendPlatform): string {
  switch (platform) {
    case "linux":
      return "Linux";
    case "windows":
      return "Windows";
    default:
      return "Cross-Platform";
  }
}

export const BackendCard = memo(function BackendCard({
  backend,
  isActive,
  updateInfo,
  checking,
  activating,
  installing,
  onActivate,
  onCheckUpdate,
  onInstallOrUpdate,
}: {
  backend: BackendStatus;
  isActive: boolean;
  updateInfo: BackendUpdateInfo | undefined;
  checking: boolean;
  activating: boolean;
  installing: boolean;
  onActivate: () => void;
  onCheckUpdate: () => void;
  onInstallOrUpdate: () => void;
}) {
  const t = useI18n();
  const hasUpstream = backend.upstream_repo !== null;
  const canInstall = updateInfo?.can_auto_install ?? backend.can_auto_install;

  const handleInstallClick = () => {
    modals.openConfirmModal({
      title: t.backendsInstallConfirmTitle,
      children: (
        <Stack gap="xs">
          <Text size="sm" fw={600}>
            {backend.display_name}
            {updateInfo?.latest_version
              ? ` → ${updateInfo.latest_version}`
              : ""}
          </Text>
          <Text size="sm">{t.backendsInstallConfirmBody}</Text>
        </Stack>
      ),
      labels: {
        confirm: backend.installed ? t.backendsUpdate : t.backendsInstall,
        cancel: t.inspCancel,
      },
      onConfirm: onInstallOrUpdate,
    });
  };

  const tooltipContent = updateInfo
    ? [
        updateInfo.published_at ? `${updateInfo.published_at}` : null,
        updateInfo.release_notes || updateInfo.error || null,
      ]
        .filter(Boolean)
        .join(" · ")
    : "";

  return (
    <Card
      p="md"
      h="100%"
      className={`${classes.card} ${isActive ? classes.cardActive : ""}`}
    >
      <Stack gap="sm" h="100%" justify="space-between">
        <Stack gap="xs">
          <Group justify="space-between" gap="xs">
            <Group gap="xs" wrap="nowrap" className={classes.headerLeft}>
              <ThemeIcon
                size={26}
                variant="default"
                color={isActive ? "brand" : backend.ready ? "teal" : "orange"}
                aria-hidden="true"
                className={classes.noShrink}
              >
                <IconServer
                  size={14}
                  color={iconColor(
                    isActive ? "brand" : backend.ready ? "teal" : "orange",
                  )}
                />
              </ThemeIcon>
              <Text
                fw={600}
                size="sm"
                lineClamp={1}
                c="var(--mantine-color-bright)"
              >
                {backend.display_name}
              </Text>
            </Group>
            <Group gap={6} wrap="nowrap" className={classes.noShrink}>
              {isActive ? (
                <Badge
                  size="xs"
                  color="brand"
                  leftSection={<IconCheck size={10} aria-hidden="true" />}
                >
                  {t.backendsActive}
                </Badge>
              ) : null}
              <Badge size="xs" variant="outline" color="gray">
                {platformLabel(backend.platform)}
              </Badge>
              <Badge
                size="xs"
                variant="dot"
                color={backend.ready ? "teal" : "yellow"}
              >
                {backend.ready ? t.backendsReady : t.backendsNotReady}
              </Badge>
            </Group>
          </Group>

          <Group gap={6}>
            <Badge size="xs" variant="default">
              {t.backendsLocalVersion}:{" "}
              {backend.local_version ??
                (backend.installed ? "unknown" : t.backendsNotInstalled)}
            </Badge>

            {updateInfo?.error ? (
              <Tooltip label={updateInfo.error}>
                <Badge size="xs" variant="outline" color="red">
                  {updateInfo.error.slice(0, 26)}
                </Badge>
              </Tooltip>
            ) : updateInfo?.latest_version ? (
              <Tooltip
                label={tooltipContent || updateInfo.latest_version}
                multiline
                w={280}
              >
                <Badge
                  size="xs"
                  variant="outline"
                  color={updateInfo.has_update ? "brand" : "teal"}
                  leftSection={
                    updateInfo.has_update ? (
                      <IconSparkles size={11} aria-hidden="true" />
                    ) : (
                      <IconCheck size={11} aria-hidden="true" />
                    )
                  }
                >
                  {updateInfo.has_update
                    ? `${t.backendsUpdateAvailable}: ${updateInfo.latest_version}`
                    : `${t.backendsUpToDate} (${updateInfo.latest_version})`}
                </Badge>
              </Tooltip>
            ) : null}

            {updateInfo?.release_url ? (
              <Tooltip label={t.backendsOpenRelease}>
                <Badge
                  component="a"
                  href={updateInfo.release_url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    if (updateInfo.release_url) {
                      openExternalLink(updateInfo.release_url, e);
                    }
                  }}
                  size="xs"
                  variant="outline"
                  color="gray"
                  className={classes.releaseBadge}
                  rightSection={
                    <IconExternalLink size={10} aria-hidden="true" />
                  }
                >
                  Release
                </Badge>
              </Tooltip>
            ) : backend.upstream_repo ? (
              <Tooltip label={`https://github.com/${backend.upstream_repo}`}>
                <Badge
                  component="a"
                  href={`https://github.com/${backend.upstream_repo}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => {
                    openExternalLink(
                      `https://github.com/${backend.upstream_repo}`,
                      e,
                    );
                  }}
                  size="xs"
                  variant="outline"
                  color="gray"
                  className={classes.repoBadge}
                  rightSection={
                    <IconExternalLink size={10} aria-hidden="true" />
                  }
                >
                  {backend.upstream_repo}
                </Badge>
              </Tooltip>
            ) : null}
          </Group>

          <Text size="xs" fw={500}>
            {backend.summary}
          </Text>

          {backend.details ? (
            <Text size="xs" className="selectable">
              {backend.details}
            </Text>
          ) : null}

          {!backend.ready && backend.install_hint ? (
            <Alert
              variant="outline"
              color="yellow"
              p="xs"
              icon={<IconInfoCircle size={15} aria-hidden="true" />}
            >
              <Group
                justify="space-between"
                wrap="nowrap"
                align="flex-start"
                gap="xs"
              >
                <Text size="xs" className="selectable" flex={1} miw={0}>
                  {backend.install_hint}
                </Text>
                <CopyButton value={backend.install_hint}>
                  {({ copied, copy }) => (
                    <Tooltip
                      label={copied ? t.backendsHintCopied : t.backendsCopyHint}
                    >
                      <ActionIcon
                        size="xs"
                        variant="default"
                        color={copied ? "teal" : undefined}
                        aria-label={t.backendsCopyHint}
                        onClick={copy}
                        className={classes.noShrink}
                      >
                        {copied ? (
                          <IconCheck size={12} aria-hidden="true" />
                        ) : (
                          <IconCopy size={12} aria-hidden="true" />
                        )}
                      </ActionIcon>
                    </Tooltip>
                  )}
                </CopyButton>
              </Group>
            </Alert>
          ) : null}
        </Stack>

        <Stack gap="xs">
          <Divider />
          <Group justify="space-between" gap="xs">
            <Group gap={6} wrap="nowrap">
              {hasUpstream ? (
                <Button
                  size="xs"
                  variant="default"
                  loading={checking}
                  leftSection={<IconRefresh size={13} aria-hidden="true" />}
                  onClick={onCheckUpdate}
                >
                  {checking ? t.backendsChecking : t.backendsCheckUpdate}
                </Button>
              ) : null}

              {canInstall ? (
                <Button
                  size="xs"
                  variant={updateInfo?.has_update ? "filled" : "default"}
                  loading={installing}
                  leftSection={
                    backend.installed ? (
                      <IconSparkles size={13} aria-hidden="true" />
                    ) : (
                      <IconDownload size={13} aria-hidden="true" />
                    )
                  }
                  onClick={handleInstallClick}
                >
                  {backend.installed ? t.backendsUpdate : t.backendsInstall}
                </Button>
              ) : null}
            </Group>

            <Button
              size="xs"
              variant="default"
              disabled={isActive}
              loading={activating}
              leftSection={
                isActive ? <IconCheck size={14} aria-hidden="true" /> : null
              }
              aria-pressed={isActive}
              onClick={onActivate}
            >
              {isActive ? t.backendsActive : t.backendsActivate}
            </Button>
          </Group>
        </Stack>
      </Stack>
    </Card>
  );
});
