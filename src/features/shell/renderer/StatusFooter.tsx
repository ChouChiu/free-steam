import {
  useActivateBackendMutation,
  useBackendsQuery,
  useRestartSteamMutation,
} from "@features/backends/renderer";
import {
  DEFAULT_SETTINGS,
  useHealthReportQuery,
  useSettingsQuery,
} from "@features/settings/renderer";
import { useActiveTaskStats } from "@features/tasks/renderer";
import {
  ColorSwatch,
  Divider,
  Group,
  Kbd,
  Loader,
  Menu,
  Progress,
  Text,
  Tooltip,
  UnstyledButton,
} from "@mantine/core";
import { useRefreshAll } from "@shared/renderer/hooks/useRefreshAll";
import { useI18n } from "@shared/renderer/i18n";
import { formatShortcut } from "@shared/renderer/lib/platform";
import {
  IconCheck,
  IconChevronUp,
  IconServer,
  IconWorld,
} from "@tabler/icons-react";
import { useIsFetching } from "@tanstack/react-query";
import { memo, useState } from "react";
import classes from "./StatusFooter.module.css";
import { useShellStore } from "./store";

/** Isolated leaf subscriber for global fetching spinner. */
const FooterFetchingIndicator = memo(function FooterFetchingIndicator() {
  const isFetching = useIsFetching() > 0;
  return isFetching ? <Loader size={10} /> : null;
});

/** Isolated leaf subscriber so live task progress never re-renders the StatusFooter shell. */
const FooterRightRegion = memo(function FooterRightRegion({
  onFocusSearch,
}: {
  onFocusSearch: () => void;
}) {
  const t = useI18n();
  const setActivePage = useShellStore((s) => s.setActivePage);
  const openSpotlight = useShellStore((s) => s.openSpotlight);
  const { data: taskStats } = useActiveTaskStats();
  const refreshAll = useRefreshAll();

  const activeTaskCount = taskStats?.activeTaskCount ?? 0;
  const activeTaskProgress = taskStats?.activeTaskProgress ?? 0;

  if (activeTaskCount > 0) {
    return (
      <UnstyledButton
        type="button"
        className={classes.itemButton}
        onClick={() => setActivePage("tasks")}
        aria-live="polite"
      >
        <Text size="xs">
          {activeTaskCount} {t.tasksActiveSuffix}
        </Text>
        <Progress
          w={88}
          size="xs"
          value={activeTaskProgress}
          animated
          visibleFrom="xs"
          aria-label={t.ariaTaskProgress}
        />
        <Text size="xs" className={classes.taskPercent} span>
          {activeTaskProgress}%
        </Text>
      </UnstyledButton>
    );
  }

  return (
    <Group gap={4} wrap="nowrap" className={classes.hints} visibleFrom="sm">
      <UnstyledButton
        type="button"
        className={classes.itemButton}
        onClick={() => openSpotlight()}
      >
        <Text size="xs" span>
          {t.footerHintSearch}
        </Text>
        <Kbd size="xs">{formatShortcut("K")}</Kbd>
      </UnstyledButton>
      <UnstyledButton
        type="button"
        className={classes.itemButton}
        onClick={onFocusSearch}
      >
        <Text size="xs" span>
          {t.footerHintFilter}
        </Text>
        <Kbd size="xs">{formatShortcut("F")}</Kbd>
      </UnstyledButton>
      <UnstyledButton
        type="button"
        className={classes.itemButton}
        onClick={() => void refreshAll()}
      >
        <FooterFetchingIndicator />
        <Text size="xs" span>
          {t.footerHintRefresh}
        </Text>
        <Kbd size="xs">{formatShortcut("R")}</Kbd>
      </UnstyledButton>
    </Group>
  );
});

export function StatusFooter({ onFocusSearch }: { onFocusSearch: () => void }) {
  const t = useI18n();
  const setActivePage = useShellStore((s) => s.setActivePage);
  const [backendMenuOpened, setBackendMenuOpened] = useState(false);
  const { data: healthReport } = useHealthReportQuery();
  const { data: backends = [] } = useBackendsQuery({
    enabled: backendMenuOpened,
  });
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const activateBackend = useActivateBackendMutation();
  const restartSteam = useRestartSteamMutation();

  const backendReady = healthReport?.active_backend_ready ?? false;
  const backendLabel = healthReport?.active_backend_name ?? t.navBackends;
  const steamRunning = healthReport?.steam_running ?? false;

  return (
    <Group justify="space-between" h="100%" px="sm" gap="sm" wrap="nowrap">
      <Group gap={4} wrap="nowrap" className={classes.leftGroup}>
        <Menu
          opened={backendMenuOpened}
          onChange={setBackendMenuOpened}
          position="top-start"
          width={300}
          withinPortal
          floatingStrategy="fixed"
          shadow="md"
        >
          <Menu.Target>
            <UnstyledButton
              type="button"
              className={`${classes.itemButton} ${classes.backendButton}`}
              aria-label={`${t.footerSwitchBackend}: ${backendLabel}`}
            >
              <ColorSwatch
                size={8}
                withShadow={false}
                color={
                  backendReady
                    ? "var(--mantine-color-teal-filled)"
                    : "var(--mantine-color-yellow-filled)"
                }
                aria-hidden="true"
                className={classes.icon}
              />
              <IconServer
                size={13}
                stroke={1.8}
                className={classes.icon}
                aria-hidden="true"
              />
              <Text size="xs" className={classes.backendLabel} span>
                {backendLabel}
              </Text>
              <IconChevronUp
                size={12}
                stroke={1.8}
                className={classes.chevron}
                aria-hidden="true"
              />
            </UnstyledButton>
          </Menu.Target>
          <Menu.Dropdown>
            <Menu.Label>{t.footerSwitchBackend}</Menu.Label>
            {backends.map((b) => {
              const isCurrent = b.id === settings.active_backend;
              return (
                <Menu.Item
                  key={b.id}
                  leftSection={
                    <ColorSwatch
                      size={8}
                      withShadow={false}
                      color={
                        b.ready
                          ? "var(--mantine-color-teal-filled)"
                          : "var(--mantine-color-yellow-filled)"
                      }
                      aria-hidden="true"
                    />
                  }
                  rightSection={
                    isCurrent ? (
                      <IconCheck size={14} aria-hidden="true" />
                    ) : null
                  }
                  onClick={() => {
                    if (!isCurrent) activateBackend.mutate(b.id);
                  }}
                >
                  <Text size="sm" fw={isCurrent ? 600 : 400} lineClamp={1}>
                    {b.display_name}
                  </Text>
                </Menu.Item>
              );
            })}
            <Menu.Divider />
            <Menu.Item
              leftSection={<IconServer size={14} aria-hidden="true" />}
              onClick={() => setActivePage("backends")}
            >
              {t.footerManageBackends}
            </Menu.Item>
          </Menu.Dropdown>
        </Menu>

        <Divider orientation="vertical" my={6} visibleFrom="xs" />

        <Tooltip
          label={t.footerClickRestartSteam}
          position="top"
          floatingStrategy="fixed"
        >
          <UnstyledButton
            type="button"
            className={classes.itemButton}
            disabled={restartSteam.isPending}
            onClick={() => restartSteam.mutate()}
            visibleFrom="xs"
          >
            {restartSteam.isPending ? (
              <Loader size={10} />
            ) : (
              <ColorSwatch
                size={8}
                withShadow={false}
                color={
                  steamRunning
                    ? "var(--mantine-color-teal-filled)"
                    : "var(--mantine-color-gray-5)"
                }
                aria-hidden="true"
              />
            )}
            <Text size="xs" span>
              {steamRunning ? t.steamRunning : t.steamStopped}
            </Text>
          </UnstyledButton>
        </Tooltip>

        {healthReport ? (
          <>
            <Divider orientation="vertical" my={6} visibleFrom="sm" />
            <UnstyledButton
              type="button"
              className={classes.itemButton}
              onClick={() => setActivePage("sources")}
              visibleFrom="sm"
            >
              <IconWorld size={13} stroke={1.8} aria-hidden="true" />
              <Text size="xs" span>
                {healthReport.enabled_source_count} {t.footerSourcesSuffix}
              </Text>
            </UnstyledButton>
          </>
        ) : null}
      </Group>

      <FooterRightRegion onFocusSearch={onFocusSearch} />
    </Group>
  );
}
