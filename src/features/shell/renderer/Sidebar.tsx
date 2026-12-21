import { useRestartSteamMutation } from "@features/backends/renderer";
import { usePackagesStore } from "@features/packages/renderer";
import {
  DEFAULT_SETTINGS,
  useSettingsQuery,
  useToggleThemeMutation,
} from "@features/settings/renderer";
import { useActiveTaskStats } from "@features/tasks/renderer";
import {
  ActionIcon,
  Badge,
  Button,
  Divider,
  Group,
  Input,
  Kbd,
  NavLink,
  Stack,
  Text,
  ThemeIcon,
  Tooltip,
} from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import {
  iconColor,
  PAGE_ICON_COLOR,
} from "@shared/renderer/lib/categoryColors";
import { formatShortcut } from "@shared/renderer/lib/platform";
import type { AppPage } from "@shared/types/index.ts";
import {
  IconBooks,
  IconChecklist,
  IconCompass,
  IconDeviceGamepad2,
  IconFileImport,
  IconMoon,
  IconPower,
  IconSearch,
  IconServer,
  IconSettings,
  IconSun,
  IconWorld,
} from "@tabler/icons-react";
import { memo } from "react";
import classes from "./Sidebar.module.css";
import { useShellStore } from "./store";

interface NavItem {
  page: AppPage;
  label: string;
  icon: typeof IconBooks;
  shortcut: string;
}

/** Isolated leaf subscriber so live task ticks never re-render the entire Sidebar. */
const SidebarTaskBadge = memo(function SidebarTaskBadge({
  showShortcuts,
  shortcutLabel,
}: {
  showShortcuts: boolean;
  shortcutLabel: string;
}) {
  const t = useI18n();
  const { data: taskStats } = useActiveTaskStats();
  const count = taskStats?.activeTaskCount ?? 0;

  if (count > 0 && !showShortcuts) {
    return (
      <Badge
        size="xs"
        color="brand"
        aria-label={`${count} ${t.tasksActiveSuffix}`}
      >
        {count}
      </Badge>
    );
  }

  return (
    <Kbd
      size="xs"
      className={`${classes.shortcutHint} ${showShortcuts ? classes.shortcutHintVisible : ""}`}
      aria-hidden="true"
    >
      {shortcutLabel}
    </Kbd>
  );
});

export function Sidebar({
  showShortcuts = false,
  onNavigate,
}: {
  showShortcuts?: boolean;
  onNavigate?: () => void;
}) {
  const t = useI18n();
  const activePage = useShellStore((s) => s.activePage);
  const setActivePage = useShellStore((s) => s.setActivePage);
  const openSpotlight = useShellStore((s) => s.openSpotlight);

  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const openImportWizard = usePackagesStore((s) => s.openImportWizard);
  const restartSteam = useRestartSteamMutation();
  const toggleTheme = useToggleThemeMutation();

  const primaryItems: ReadonlyArray<NavItem> = [
    { page: "library", label: t.navLibrary, icon: IconBooks, shortcut: "1" },
    {
      page: "discover",
      label: t.navDiscover,
      icon: IconCompass,
      shortcut: "2",
    },
  ];

  const managementItems: ReadonlyArray<NavItem> = [
    { page: "tasks", label: t.navTasks, icon: IconChecklist, shortcut: "3" },
    { page: "sources", label: t.navSources, icon: IconWorld, shortcut: "4" },
    {
      page: "backends",
      label: t.navBackends,
      icon: IconServer,
      shortcut: "5",
    },
  ];

  const navigate = (page: AppPage) => {
    setActivePage(page);
    onNavigate?.();
  };

  const renderNavItem = (item: NavItem) => {
    const Icon = item.icon;
    const isActive = activePage === item.page;
    const shortcutLabel = formatShortcut(item.shortcut);

    return (
      <div key={item.page} className={classes.navItemWrapper}>
        <NavLink
          component="button"
          type="button"
          variant="rail"
          size="md"
          color="brand"
          active={isActive}
          classNames={{ root: classes.navLink }}
          aria-current={isActive ? "page" : undefined}
          label={
            <Text
              size="sm"
              fw={isActive ? 600 : 500}
              c={isActive ? "var(--mantine-color-bright)" : undefined}
              span
            >
              {item.label}
            </Text>
          }
          leftSection={
            <Icon
              size={20}
              stroke={1.75}
              color={iconColor(PAGE_ICON_COLOR[item.page])}
              aria-hidden="true"
            />
          }
          rightSection={
            item.page === "tasks" ? (
              <SidebarTaskBadge
                showShortcuts={showShortcuts}
                shortcutLabel={shortcutLabel}
              />
            ) : (
              <Kbd
                size="xs"
                className={`${classes.shortcutHint} ${showShortcuts ? classes.shortcutHintVisible : ""}`}
                aria-hidden="true"
              >
                {shortcutLabel}
              </Kbd>
            )
          }
          onClick={() => navigate(item.page)}
        />
      </div>
    );
  };

  return (
    <Stack
      component="nav"
      aria-label={t.ariaMainNav}
      h="100%"
      justify="space-between"
      py="sm"
    >
      <Stack gap="sm">
        <Group justify="space-between" gap="xs" px="md" py={4} wrap="nowrap">
          <Group gap="xs" wrap="nowrap">
            <ThemeIcon
              size={30}
              variant="default"
              color="brand"
              className={classes.brandIcon}
              aria-hidden="true"
            >
              <IconDeviceGamepad2 size={18} color={iconColor("brand")} />
            </ThemeIcon>
            <Text fw={700} size="md" c="var(--mantine-color-bright)">
              {t.appTitle}
            </Text>
          </Group>
          <Badge size="xs" variant="default">
            v{__APP_VERSION__}
          </Badge>
        </Group>

        <Stack px="sm" gap="sm">
          <Input
            component="button"
            type="button"
            pointer
            size="sm"
            className={classes.searchTrigger}
            leftSection={<IconSearch size={15} aria-hidden="true" />}
            rightSection={<Kbd size="xs">{formatShortcut("K")}</Kbd>}
            rightSectionWidth={58}
            onClick={() => openSpotlight()}
          >
            <span className={classes.searchLabel}>{t.spotlightButton}</span>
          </Input>
        </Stack>

        <Stack gap={2}>
          {primaryItems.map(renderNavItem)}
          <Divider my={6} mx="sm" />
          {managementItems.map(renderNavItem)}
        </Stack>
      </Stack>

      <Stack gap="xs" px="sm">
        <Divider />
        <Button
          variant="default"
          size="sm"
          fullWidth
          justify="flex-start"
          leftSection={
            <IconFileImport
              size={16}
              color={iconColor("blue")}
              aria-hidden="true"
            />
          }
          onClick={() => {
            openImportWizard();
            onNavigate?.();
          }}
        >
          {t.actionImport}
        </Button>
        <Group gap="xs" wrap="nowrap">
          <Button
            variant="default"
            size="sm"
            flex={1}
            justify="flex-start"
            className={
              activePage === "settings" ? classes.settingsActive : undefined
            }
            leftSection={
              <IconSettings
                size={16}
                color={
                  activePage === "settings"
                    ? "var(--mantine-color-brand-text)"
                    : iconColor("indigo")
                }
                aria-hidden="true"
              />
            }
            aria-current={activePage === "settings" ? "page" : undefined}
            onClick={() => navigate("settings")}
          >
            {t.navSettings}
          </Button>
          <Tooltip.Group openDelay={350} closeDelay={120}>
            <Tooltip label={t.actionRestartSteam}>
              <ActionIcon
                variant="default"
                size="input-sm"
                loading={restartSteam.isPending}
                onClick={() => restartSteam.mutate()}
                aria-label={t.actionRestartSteam}
              >
                <IconPower
                  size={16}
                  color={iconColor("orange")}
                  aria-hidden="true"
                />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t.actionToggleTheme}>
              <ActionIcon
                variant="default"
                size="input-sm"
                loading={toggleTheme.isPending}
                onClick={() => toggleTheme.mutate()}
                aria-label={t.actionToggleTheme}
              >
                {settings.dark_theme ? (
                  <IconSun
                    size={16}
                    color={iconColor("orange")}
                    aria-hidden="true"
                  />
                ) : (
                  <IconMoon
                    size={16}
                    color={iconColor("indigo")}
                    aria-hidden="true"
                  />
                )}
              </ActionIcon>
            </Tooltip>
          </Tooltip.Group>
        </Group>
      </Stack>
    </Stack>
  );
}
