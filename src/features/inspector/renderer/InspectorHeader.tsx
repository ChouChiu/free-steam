import * as M from "@mantine/core";
import {
  AppIcon,
  BRIGHT_TEXT,
  CoverImage,
  IconButton,
  Row,
  SECONDARY_TEXT,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openExternalLink } from "@shared/renderer/lib/utils";
import type { LibraryItem } from "@shared/types/index.ts";
import {
  IconBox,
  IconCheck,
  IconCircleDashed,
  IconCopy,
  IconDatabase,
  IconExternalLink,
  IconFileCode,
  IconLayoutSidebarRightCollapse,
  IconRefresh,
  IconWorld,
} from "@tabler/icons-react";
import classes from "./GameInspectorAside.module.css";

export function InspectorHeaderBar({
  appId,
  immersiveTitleBar = false,
  onClose,
}: {
  appId: number;
  immersiveTitleBar?: boolean;
  onClose: () => void;
}) {
  const t = useI18n();
  return (
    <Split
      className={`${classes.header} ${immersiveTitleBar ? classes.headerImmersive : ""}`}
    >
      <Row miw={0} gap="xs">
        <IconButton
          size="sm"
          icon={IconLayoutSidebarRightCollapse}
          iconSize={16}
          label={t.ariaCloseInspector}
          tooltip={`${t.ariaCloseInspector} (Esc)`}
          className={classes.headerActions}
          onClick={onClose}
        />
        <M.Text size="sm" fw={600} c={BRIGHT_TEXT} truncate="end">
          {t.inspTitle}
        </M.Text>
        <StatusBadge
          variant="outline"
          color="brand"
          ff="monospace"
          className={classes.noShrink}
        >
          #{appId}
        </StatusBadge>
      </Row>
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
  refreshing,
  onRefresh,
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
  refreshing: boolean;
  onRefresh: () => void;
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
    <M.Stack gap="sm">
      <M.Box className={classes.coverFrame}>
        <CoverImage appId={appId} src={headerUrl} alt={title} radius={0} />
      </M.Box>

      <M.Stack gap="xs">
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
            variant={isInstalled ? "outline" : "default"}
            color={isInstalled ? "teal" : undefined}
            leftSection={
              <AppIcon
                icon={isInstalled ? IconCheck : IconCircleDashed}
                size={12}
              />
            }
            className={classes.noShrink}
          >
            {isInstalled ? t.badgeInstalled : t.badgeNotInstalled}
          </StatusBadge>
        </Split>

        <Split align="center" gap="xs">
          <M.Group gap="xs" miw={0}>
            <M.CopyButton value={String(appId)}>
              {({ copied, copy }) => (
                <M.Tooltip label={copied ? t.inspCopyId : t.ariaCopyAppId}>
                  <M.Badge
                    component="button"
                    type="button"
                    size="sm"
                    variant="default"
                    color={copied ? "teal" : undefined}
                    className={classes.clickableBadge}
                    aria-label={`${t.ariaCopyAppId} ${appId}`}
                    rightSection={
                      <AppIcon icon={copied ? IconCheck : IconCopy} size={12} />
                    }
                    onClick={copy}
                  >
                    AppID {appId}
                  </M.Badge>
                </M.Tooltip>
              )}
            </M.CopyButton>
            {releaseDate && (
              <M.Text size="xs" c={SECONDARY_TEXT}>
                {releaseDate}
              </M.Text>
            )}
          </M.Group>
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
                  void openExternalLink(
                    `https://steamdb.info/app/${appId}/`,
                    event,
                  )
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
            </Row>
          </M.Tooltip.Group>
        </Split>

        {isLoadingDetail && !description ? (
          <M.Stack gap={4} aria-label={t.inspLoadingDetail}>
            <M.Skeleton h={10} w="95%" />
            <M.Skeleton h={10} w="80%" />
          </M.Stack>
        ) : description ? (
          <M.Text
            size="xs"
            c={SECONDARY_TEXT}
            lh={1.55}
            lineClamp={3}
            className="selectable"
          >
            {description}
          </M.Text>
        ) : null}
      </M.Stack>

      {isInstalled && libraryItem && (
        <div className={classes.telemetryStrip}>
          <Split gap="sm">
            {installedStats.map((stat, index) => (
              <Row key={stat.label} gap="sm" flex={1}>
                {index > 0 && <M.Divider orientation="vertical" my={2} />}
                <Split gap="xs" flex={1}>
                  <Row gap={4}>
                    <span className={classes.mutedIcon}>
                      <AppIcon icon={stat.icon} size={14} color={stat.color} />
                    </span>
                    <M.Text size="xs" c={SECONDARY_TEXT}>
                      {stat.label}
                    </M.Text>
                  </Row>
                  <M.Text
                    size="sm"
                    fw={700}
                    ff="monospace"
                    ta="right"
                    c={BRIGHT_TEXT}
                  >
                    {stat.value}
                  </M.Text>
                </Split>
              </Row>
            ))}
          </Split>
          <M.Divider my={8} />
          <M.Tooltip label={sourceDisplayName} openDelay={350}>
            <Split>
              <Row gap={4} className={classes.noShrink}>
                <span className={classes.mutedIcon}>
                  <AppIcon icon={IconWorld} size={14} color="teal" />
                </span>
                <M.Text size="xs" c={SECONDARY_TEXT}>
                  {t.inspSourceUsed}
                </M.Text>
              </Row>
              <M.Text
                size="xs"
                fw={500}
                ff="monospace"
                c={BRIGHT_TEXT}
                lineClamp={1}
                className="selectable"
              >
                {sourceDisplayName}
              </M.Text>
            </Split>
          </M.Tooltip>
        </div>
      )}
    </M.Stack>
  );
}
