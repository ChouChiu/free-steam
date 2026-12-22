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
import * as M from "@mantine/core";
import { AppIcon, Row, Split } from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { useRefreshAll } from "@shared/renderer/lib/query";
import { formatShortcut } from "@shared/renderer/lib/utils";
import {
  IconCheck,
  IconChevronUp,
  IconServer,
  IconWorld,
} from "@tabler/icons-react";
import { useIsFetching } from "@tanstack/react-query";
import { memo, useState } from "react";
import { useShellStore } from ".";

function StatusDot({ colorVar }: { colorVar: string }) {
  return (
    <M.ColorSwatch
      size={8}
      withShadow={false}
      color={`var(--mantine-color-${colorVar})`}
      aria-hidden="true"
      className="no-shrink"
    />
  );
}

const FetchIndicator = memo(function FetchIndicator() {
  return useIsFetching() > 0 ? <M.Loader size={10} /> : null;
});

const FooterShortcutsOrTasks = memo(function FooterShortcutsOrTasks({
  onFocusSearch,
}: {
  onFocusSearch: () => void;
}) {
  const t = useI18n();
  const { setActivePage, openSpotlight } = useShellStore();
  const { activeTaskCount = 0, activeTaskProgress = 0 } =
    useActiveTaskStats().data ?? {};
  const refreshAll = useRefreshAll();

  if (activeTaskCount > 0) {
    return (
      <M.UnstyledButton
        type="button"
        className="fs-footer-btn"
        onClick={() => setActivePage("tasks")}
        aria-live="polite"
      >
        <M.Text size="xs">
          {activeTaskCount} {t.tasksActiveSuffix}
        </M.Text>
        <M.Progress
          w={88}
          size="xs"
          value={activeTaskProgress}
          animated
          visibleFrom="xs"
          aria-label={t.ariaTaskProgress}
        />
        <M.Text size="xs" ff="monospace" span>
          {activeTaskProgress}%
        </M.Text>
      </M.UnstyledButton>
    );
  }

  const quickHints = [
    {
      key: "K",
      label: t.footerHintSearch,
      onClick: openSpotlight,
      leading: null,
    },
    {
      key: "F",
      label: t.footerHintFilter,
      onClick: onFocusSearch,
      leading: null,
    },
    {
      key: "R",
      label: t.footerHintRefresh,
      onClick: () => void refreshAll(),
      leading: <FetchIndicator />,
    },
  ];

  return (
    <Row gap={4} className="no-shrink" visibleFrom="sm">
      {quickHints.map((hint) => (
        <M.UnstyledButton
          key={hint.key}
          type="button"
          className="fs-footer-btn"
          onClick={hint.onClick}
        >
          {hint.leading}
          <M.Text size="xs" span>
            {hint.label}
          </M.Text>
          <M.Kbd size="xs">{formatShortcut(hint.key)}</M.Kbd>
        </M.UnstyledButton>
      ))}
    </Row>
  );
});

export function StatusFooter({ onFocusSearch }: { onFocusSearch: () => void }) {
  const t = useI18n();
  const setActivePage = useShellStore((state) => state.setActivePage);
  const [menuOpened, setMenuOpened] = useState(false);

  const { data: health } = useHealthReportQuery();
  const { data: backends = [] } = useBackendsQuery({ enabled: menuOpened });
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const activateBackend = useActivateBackendMutation();
  const restartSteam = useRestartSteamMutation();

  const backendLabel = health?.active_backend_name ?? t.navBackends;
  const steamRunning = health?.steam_running ?? false;

  return (
    <Split h="100%" px="sm" gap="sm">
      <Row gap={4} flex={1} miw={0} style={{ overflow: "hidden" }}>
        <M.Menu
          opened={menuOpened}
          onChange={setMenuOpened}
          position="top-start"
          width={300}
          withinPortal
          floatingStrategy="fixed"
          shadow="md"
        >
          <M.Menu.Target>
            <M.UnstyledButton
              type="button"
              className="fs-footer-btn"
              style={{
                maxWidth: "100%",
                minWidth: 0,
                flexShrink: 1,
                overflow: "hidden",
              }}
              aria-label={`${t.footerSwitchBackend}: ${backendLabel}`}
            >
              <StatusDot
                colorVar={
                  health?.active_backend_ready ? "teal-filled" : "yellow-filled"
                }
              />
              <IconServer
                size={13}
                stroke={1.8}
                className="no-shrink"
                aria-hidden="true"
              />
              <M.Text size="xs" truncate="end" miw={0} span>
                {backendLabel}
              </M.Text>
              <IconChevronUp
                size={12}
                stroke={1.8}
                className="no-shrink"
                style={{ opacity: 0.65 }}
                aria-hidden="true"
              />
            </M.UnstyledButton>
          </M.Menu.Target>
          <M.Menu.Dropdown>
            <M.Menu.Label>{t.footerSwitchBackend}</M.Menu.Label>
            {backends.map((backend) => {
              const isCurrent = backend.id === settings.active_backend;
              return (
                <M.Menu.Item
                  key={backend.id}
                  leftSection={
                    <StatusDot
                      colorVar={backend.ready ? "teal-filled" : "yellow-filled"}
                    />
                  }
                  rightSection={
                    isCurrent && <AppIcon icon={IconCheck} size={14} />
                  }
                  onClick={() =>
                    !isCurrent && activateBackend.mutate(backend.id)
                  }
                >
                  <M.Text size="sm" fw={isCurrent ? 600 : 400} lineClamp={1}>
                    {backend.display_name}
                  </M.Text>
                </M.Menu.Item>
              );
            })}
            <M.Menu.Divider />
            <M.Menu.Item
              leftSection={<AppIcon icon={IconServer} size={14} />}
              onClick={() => setActivePage("backends")}
            >
              {t.footerManageBackends}
            </M.Menu.Item>
          </M.Menu.Dropdown>
        </M.Menu>

        <M.Divider orientation="vertical" my={6} visibleFrom="xs" />

        <M.Tooltip
          label={t.footerClickRestartSteam}
          position="top"
          floatingStrategy="fixed"
        >
          <M.UnstyledButton
            type="button"
            className="fs-footer-btn"
            disabled={restartSteam.isPending}
            onClick={() => restartSteam.mutate()}
            visibleFrom="xs"
          >
            {restartSteam.isPending ? (
              <M.Loader size={10} />
            ) : (
              <StatusDot colorVar={steamRunning ? "teal-filled" : "gray-5"} />
            )}
            <M.Text size="xs" span>
              {steamRunning ? t.steamRunning : t.steamStopped}
            </M.Text>
          </M.UnstyledButton>
        </M.Tooltip>

        {health && (
          <>
            <M.Divider orientation="vertical" my={6} visibleFrom="sm" />
            <M.UnstyledButton
              type="button"
              className="fs-footer-btn"
              onClick={() => setActivePage("sources")}
              visibleFrom="sm"
            >
              <IconWorld size={13} stroke={1.8} aria-hidden="true" />
              <M.Text size="xs" span>
                {health.enabled_source_count} {t.footerSourcesSuffix}
              </M.Text>
            </M.UnstyledButton>
          </>
        )}
      </Row>

      <FooterShortcutsOrTasks onFocusSearch={onFocusSearch} />
    </Split>
  );
}
