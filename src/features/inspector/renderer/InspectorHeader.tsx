import * as M from "@mantine/core";
import {
  AppIcon,
  BRIGHT_TEXT,
  CoverImage,
  IconButton,
  Row,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openExternalLink } from "@shared/renderer/lib/utils";
import type { LibraryItem } from "@shared/types/index.ts";
import {
  IconBox,
  IconCheck,
  IconCopy,
  IconDatabase,
  IconExternalLink,
  IconFileCode,
  IconRefresh,
  IconWorld,
  IconX,
} from "@tabler/icons-react";
import classes from "./GameInspectorAside.module.css";

export function InspectorHeaderBar({
  appId,
  refreshing,
  onRefresh,
  onClose,
}: {
  appId: number;
  refreshing: boolean;
  onRefresh: () => void;
  onClose: () => void;
}) {
  const t = useI18n();
  return (
    <Split px="md" py="xs" className={classes.header}>
      <Row miw={0}>
        <M.Text size="sm" fw={600} c={BRIGHT_TEXT}>
          {t.inspTitle}
        </M.Text>
        <StatusBadge color="gray" ff="monospace">
          #{appId}
        </StatusBadge>
      </Row>
      <M.Tooltip.Group openDelay={350} closeDelay={120}>
        <Row gap={4} className={classes.noShrink}>
          <IconButton
            size="sm"
            icon={IconExternalLink}
            iconSize={14}
            label={t.inspOpenStore}
            tooltip
            onClick={(event) =>
              void openExternalLink(
                `https://store.steampowered.com/app/${appId}`,
                event,
              )
            }
          />
          <IconButton
            size="sm"
            icon={IconDatabase}
            iconSize={14}
            label={t.inspOpenSteamDb}
            tooltip
            onClick={(event) =>
              void openExternalLink(`https://steamdb.info/app/${appId}/`, event)
            }
          />
          <IconButton
            size="sm"
            icon={IconRefresh}
            iconSize={14}
            label={t.inspRefreshDetail}
            tooltip
            loading={refreshing}
            onClick={onRefresh}
          />
          <IconButton
            size="sm"
            icon={IconX}
            label={t.ariaCloseInspector}
            tooltip={`${t.ariaCloseInspector} (Esc)`}
            onClick={onClose}
          />
        </Row>
      </M.Tooltip.Group>
    </Split>
  );
}

export function InspectorSummarySection({
  appId,
  title,
  headerUrl,
  description,
  releaseDate,
  isInstalled,
  isLoadingDetail,
  libraryItem,
  sourceDisplayName,
}: {
  appId: number;
  title: string;
  headerUrl: string;
  description: string;
  releaseDate: string;
  isInstalled: boolean;
  isLoadingDetail: boolean;
  libraryItem: LibraryItem | null;
  sourceDisplayName: string;
}) {
  const t = useI18n();
  const installedStats = libraryItem
    ? [
        {
          icon: IconBox,
          color: "blue" as const,
          label: t.inspDepotLabel,
          value: libraryItem.depot_count,
        },
        {
          icon: IconFileCode,
          color: "cyan" as const,
          label: t.inspManifestLabel,
          value: libraryItem.manifest_count,
        },
      ]
    : [];

  return (
    <>
      <M.Box className={classes.coverFrame}>
        <CoverImage appId={appId} src={headerUrl} alt={title} radius={8} />
      </M.Box>

      <M.Stack gap={6}>
        <Split align="flex-start">
          <M.Text
            fw={700}
            size="md"
            lineClamp={2}
            c={BRIGHT_TEXT}
            className="selectable"
          >
            {title}
          </M.Text>
          <StatusBadge
            size="sm"
            variant="dot"
            color={isInstalled ? "teal" : "gray"}
            className={classes.noShrink}
          >
            {isInstalled ? t.badgeInstalled : t.badgeNotInstalled}
          </StatusBadge>
        </Split>

        <M.Group gap="xs">
          <M.CopyButton value={String(appId)}>
            {({ copied, copy }) => (
              <M.Tooltip label={copied ? t.inspCopyId : t.ariaCopyAppId}>
                <M.Badge
                  component="button"
                  type="button"
                  size="sm"
                  variant="outline"
                  color={copied ? "teal" : "gray"}
                  className={classes.clickableBadge}
                  aria-label={`${t.ariaCopyAppId} ${appId}`}
                  rightSection={
                    <AppIcon icon={copied ? IconCheck : IconCopy} size={11} />
                  }
                  onClick={copy}
                >
                  AppID {appId}
                </M.Badge>
              </M.Tooltip>
            )}
          </M.CopyButton>
          {releaseDate && (
            <StatusBadge size="sm" variant="default">
              {t.inspReleaseLabel}: {releaseDate}
            </StatusBadge>
          )}
        </M.Group>

        {isLoadingDetail && !description ? (
          <M.Stack gap={4} aria-label={t.inspLoadingDetail}>
            <M.Skeleton h={10} w="95%" />
            <M.Skeleton h={10} w="80%" />
          </M.Stack>
        ) : description ? (
          <M.Text size="xs" lh={1.55} lineClamp={3} className="selectable">
            {description}
          </M.Text>
        ) : null}
      </M.Stack>

      {isInstalled && libraryItem && (
        <M.Paper withBorder px="sm" py="xs">
          <Split gap="sm">
            {installedStats.map((stat, index) => (
              <Row key={stat.label} gap="sm" flex={1}>
                {index > 0 && <M.Divider orientation="vertical" my={2} />}
                <Split gap={6} flex={1}>
                  <Row gap={6}>
                    <AppIcon icon={stat.icon} size={14} color={stat.color} />
                    <M.Text size="xs">{stat.label}</M.Text>
                  </Row>
                  <M.Text size="sm" fw={700} ff="monospace" c={BRIGHT_TEXT}>
                    {stat.value}
                  </M.Text>
                </Split>
              </Row>
            ))}
          </Split>
          <M.Divider my={6} />
          <M.Tooltip label={sourceDisplayName} openDelay={350}>
            <Split>
              <Row gap={6} className={classes.noShrink}>
                <AppIcon icon={IconWorld} size={14} color="teal" />
                <M.Text size="xs">{t.inspSourceUsed}</M.Text>
              </Row>
              <M.Text size="xs" fw={600} lineClamp={1} className="selectable">
                {sourceDisplayName}
              </M.Text>
            </Split>
          </M.Tooltip>
        </M.Paper>
      )}
    </>
  );
}
