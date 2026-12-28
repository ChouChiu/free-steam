import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  AppLogo,
  BRIGHT_TEXT,
  IconButton,
  Row,
  SECONDARY_TEXT,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import {
  formatShortcut,
  iconColor,
  PAGE_ICON_COLOR,
} from "@shared/renderer/lib/utils";
import {
  DEFAULT_SETTINGS,
  useActivateBackendMutation,
  useActiveTaskStats,
  useBackendsQuery,
  useHealthReportQuery,
  useRestartSteamMutation,
  useSettingsQuery,
  useToggleThemeMutation,
} from "@shared/renderer/queries";
import { usePackagesStore, useShellStore } from "@shared/renderer/state";
import type { AppPage } from "@shared/types/index.ts";
import {
  IconAlertTriangle,
  IconCheck,
  IconCircleCheck,
  IconCircleDashed,
  IconFileImport,
  IconMoon,
  IconPlayerPlay,
  IconPower,
  IconSearch,
  IconSelector,
  IconServer,
  IconSun,
} from "@tabler/icons-react";
import { memo, useState } from "react";
import { NAV_ITEMS, type NavItem } from "./navigation";
import classes from "./Sidebar.module.css";
import { useModifierHold } from "./useModifierHold";

function ShortcutHint({ visible, label }: { visible: boolean; label: string }) {
  return (
    <M.Kbd
      size="xs"
      className={`${classes.kbdHint} ${visible ? classes.kbdHintVisible : ""}`}
      aria-hidden="true"
    >
      {label}
    </M.Kbd>
  );
}

const TaskBadge = memo(function TaskBadge({
  showShortcut,
  shortcutLabel,
}: {
  showShortcut: boolean;
  shortcutLabel: string;
}) {
  const t = useI18n();
  const { activeTaskCount = 0, activeTaskProgress = 0 } =
    useActiveTaskStats().data ?? {};
  if (activeTaskCount > 0 && !showShortcut) {
    return (
      <StatusBadge
        variant="filled"
        color="brand"
        aria-label={`${activeTaskCount} ${t.tasksActiveSuffix}`}
      >
        {activeTaskProgress > 0
          ? `${activeTaskCount} · ${activeTaskProgress}%`
          : activeTaskCount}
      </StatusBadge>
    );
  }
  return <ShortcutHint visible={showShortcut} label={shortcutLabel} />;
});

function BackendStateIcon({ ready }: { ready: boolean }) {
  return ready ? (
    <IconCircleCheck
      size={14}
      stroke={1.8}
      color="var(--mantine-color-teal-text)"
      className={classes.noShrink}
      aria-hidden="true"
    />
  ) : (
    <IconAlertTriangle
      size={14}
      stroke={1.8}
      color="var(--mantine-color-yellow-text)"
      className={classes.noShrink}
      aria-hidden="true"
    />
  );
}

const SidebarEnvironmentTrigger = memo(function SidebarEnvironmentTrigger({
  onNavigate,
}: {
  onNavigate: () => void;
}) {
  const t = useI18n();
  const setActivePage = useShellStore((state) => state.setActivePage);
  const [menuOpened, setMenuOpened] = useState(false);

  const { data: health } = useHealthReportQuery();
  const { data: backends = [] } = useBackendsQuery({ enabled: menuOpened });
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const activateBackend = useActivateBackendMutation();

  const backendLabel = health?.active_backend_name ?? t.navBackends;
  const backendReady = Boolean(health?.active_backend_ready);
  const steamRunning = health?.steam_running ?? false;

  return (
    <M.Menu
      opened={menuOpened}
      onChange={setMenuOpened}
      position="top-start"
      width={280}
      withinPortal
      floatingStrategy="fixed"
      shadow="md"
    >
      <M.Menu.Target>
        <M.UnstyledButton
          type="button"
          className={`${classes.envTrigger} ${backendReady ? classes.envReady : classes.envWarn}`}
          aria-label={`${t.footerSwitchBackend}: ${backendLabel}`}
        >
          <M.Stack gap={2} miw={0} flex={1}>
            <Row gap={6} miw={0}>
              <BackendStateIcon ready={backendReady} />
              <M.Text size="xs" fw={500} c={BRIGHT_TEXT} truncate="end" miw={0}>
                {backendLabel}
              </M.Text>
            </Row>
            <Row gap={6} miw={0}>
              {steamRunning ? (
                <IconPlayerPlay
                  size={12}
                  stroke={1.8}
                  color="var(--mantine-color-teal-text)"
                  className={classes.noShrink}
                  aria-hidden="true"
                />
              ) : (
                <IconCircleDashed
                  size={12}
                  stroke={1.8}
                  color="var(--fs-text-secondary)"
                  className={classes.noShrink}
                  aria-hidden="true"
                />
              )}
              <M.Text size="xs" c={SECONDARY_TEXT} truncate="end">
                {steamRunning ? t.steamRunning : t.steamStopped}
              </M.Text>
            </Row>
          </M.Stack>
          <IconSelector
            size={14}
            stroke={1.75}
            color="var(--fs-text-secondary)"
            className={classes.noShrink}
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
              leftSection={<BackendStateIcon ready={backend.ready} />}
              rightSection={isCurrent && <AppIcon icon={IconCheck} size={14} />}
              onClick={() => !isCurrent && activateBackend.mutate(backend.id)}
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
          onClick={() => {
            setActivePage("backends");
            onNavigate();
          }}
        >
          {t.footerManageBackends}
        </M.Menu.Item>
      </M.Menu.Dropdown>
    </M.Menu>
  );
});

export function Sidebar({
  compact,
  onNavigate,
}: {
  compact: boolean;
  onNavigate: () => void;
}) {
  const t = useI18n();
  const heldModifier = useModifierHold();
  const showShortcuts = !compact && heldModifier !== null;

  const activePage = useShellStore((state) => state.activePage);
  const setActivePage = useShellStore((state) => state.setActivePage);
  const openSpotlight = useShellStore((state) => state.openSpotlight);
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const openImportWizard = usePackagesStore((state) => state.openImportWizard);
  const restartSteam = useRestartSteamMutation();
  const toggleTheme = useToggleThemeMutation();

  const navigateTo = (page: AppPage) => {
    setActivePage(page);
    onNavigate();
  };

  const renderNavItem = ({ page, labelKey, icon: Icon, shortcut }: NavItem) => {
    const isActive = activePage === page;
    const shortcutLabel = formatShortcut(shortcut);
    return (
      <div key={page} className={classes.navWrap}>
        <M.NavLink
          component="button"
          type="button"
          variant="rail"
          size="md"
          color="brand"
          active={isActive}
          classNames={{ root: classes.navLink }}
          aria-current={isActive ? "page" : undefined}
          label={
            <M.Text
              size="sm"
              fw={isActive ? 600 : 400}
              c={isActive ? BRIGHT_TEXT : undefined}
              span
            >
              {t[labelKey]}
            </M.Text>
          }
          leftSection={
            <Icon
              size={16}
              stroke={1.85}
              color={iconColor(PAGE_ICON_COLOR[page])}
              aria-hidden="true"
            />
          }
          rightSection={
            page === "tasks" ? (
              <TaskBadge
                showShortcut={showShortcuts}
                shortcutLabel={shortcutLabel}
              />
            ) : (
              <ShortcutHint visible={showShortcuts} label={shortcutLabel} />
            )
          }
          onClick={() => navigateTo(page)}
        />
      </div>
    );
  };

  return (
    <M.Stack h="100%" justify="space-between" pb="sm">
      <M.Stack gap="md">
        <Row className={classes.brandBar}>
          <AppLogo size={24} />
          <M.Text
            fw={700}
            size="sm"
            c={BRIGHT_TEXT}
            className={classes.brandTitle}
          >
            {t.appTitle}
          </M.Text>
        </Row>

        <M.Box px="sm">
          <M.Input
            component="button"
            type="button"
            pointer
            size="sm"
            w="100%"
            leftSection={<AppIcon icon={IconSearch} size={16} />}
            rightSection={<M.Kbd size="xs">{formatShortcut("K")}</M.Kbd>}
            rightSectionWidth={56}
            onClick={openSpotlight}
          >
            <M.Text size="sm" c={SECONDARY_TEXT} truncate="end" span>
              {t.spotlightButton}
            </M.Text>
          </M.Input>
        </M.Box>

        <M.Stack gap="md">
          <M.Stack gap={4}>
            <M.Text
              size="xs"
              fw={500}
              c={SECONDARY_TEXT}
              className={classes.navGroupLabel}
            >
              {t.navGroupLibrary}
            </M.Text>
            <M.Stack gap={2}>
              {NAV_ITEMS.slice(0, 2).map(renderNavItem)}
            </M.Stack>
          </M.Stack>

          <M.Stack gap={4}>
            <M.Text
              size="xs"
              fw={500}
              c={SECONDARY_TEXT}
              className={classes.navGroupLabel}
            >
              {t.navGroupManage}
            </M.Text>
            <M.Stack gap={2}>
              {NAV_ITEMS.slice(2, 6).map(renderNavItem)}
            </M.Stack>
          </M.Stack>
        </M.Stack>
      </M.Stack>

      <M.Stack gap="xs" px="sm">
        <M.Divider />
        <SidebarEnvironmentTrigger onNavigate={onNavigate} />
        <Row gap="xs">
          <ActionButton
            secondary
            size="sm"
            flex={1}
            justify="flex-start"
            icon={IconFileImport}
            iconSize={16}
            iconColor="brand"
            onClick={() => {
              openImportWizard();
              onNavigate();
            }}
          >
            {t.actionImport}
          </ActionButton>
          <M.Tooltip.Group openDelay={350} closeDelay={120}>
            <IconButton
              size="input-sm"
              icon={IconPower}
              iconSize={16}
              iconColor="orange"
              label={t.actionRestartSteam}
              tooltip
              loading={restartSteam.isPending}
              onClick={() => restartSteam.mutate()}
            />
            <IconButton
              size="input-sm"
              icon={settings.dark_theme ? IconSun : IconMoon}
              iconSize={16}
              iconColor={settings.dark_theme ? "orange" : "indigo"}
              label={t.actionToggleTheme}
              tooltip
              loading={toggleTheme.isPending}
              onClick={() => toggleTheme.mutate()}
            />
          </M.Tooltip.Group>
        </Row>
      </M.Stack>
    </M.Stack>
  );
}
