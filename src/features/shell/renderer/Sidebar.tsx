import { useRestartSteamMutation } from "@features/backends/renderer";
import { usePackagesStore } from "@features/packages/renderer";
import {
  DEFAULT_SETTINGS,
  useSettingsQuery,
  useToggleThemeMutation,
} from "@features/settings/renderer";
import { useActiveTaskStats } from "@features/tasks/renderer";
import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CategoryIcon,
  IconButton,
  Row,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import {
  formatShortcut,
  iconColor,
  PAGE_ICON_COLOR,
} from "@shared/renderer/lib/utils";
import type { AppPage } from "@shared/types/index.ts";
import {
  IconDeviceGamepad2,
  IconFileImport,
  IconMoon,
  IconPower,
  IconSearch,
  IconSettings,
  IconSun,
} from "@tabler/icons-react";
import { memo } from "react";
import { NAV_ITEMS, type NavItem, useShellStore } from ".";
import { useModifierHold } from "./useModifierHold";

function ShortcutHint({ visible, label }: { visible: boolean; label: string }) {
  return (
    <M.Kbd
      size="xs"
      className={`fs-kbd-hint ${visible ? "fs-kbd-hint-on" : ""}`}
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
  const activeCount = useActiveTaskStats().data?.activeTaskCount ?? 0;
  if (activeCount > 0 && !showShortcut) {
    return (
      <StatusBadge
        variant="filled"
        color="brand"
        aria-label={`${activeCount} ${t.tasksActiveSuffix}`}
      >
        {activeCount}
      </StatusBadge>
    );
  }
  return <ShortcutHint visible={showShortcut} label={shortcutLabel} />;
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

  const { activePage, setActivePage, openSpotlight } = useShellStore();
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
      <div key={page} className="fs-nav-wrap">
        <M.NavLink
          component="button"
          type="button"
          variant="rail"
          size="md"
          color="brand"
          active={isActive}
          classNames={{ root: "fs-nav-link" }}
          aria-current={isActive ? "page" : undefined}
          label={
            <M.Text
              size="sm"
              fw={isActive ? 600 : 500}
              c={isActive ? BRIGHT_TEXT : undefined}
              span
            >
              {t[labelKey]}
            </M.Text>
          }
          leftSection={
            <Icon
              size={20}
              stroke={1.75}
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
    <M.Stack
      component="nav"
      aria-label={t.ariaMainNav}
      h="100%"
      justify="space-between"
      py="sm"
    >
      <M.Stack gap="sm">
        <Split px="md" py={4}>
          <Row>
            <CategoryIcon
              icon={IconDeviceGamepad2}
              color="brand"
              size={30}
              iconSize={18}
            />
            <M.Text fw={700} size="md" c={BRIGHT_TEXT}>
              {t.appTitle}
            </M.Text>
          </Row>
          <StatusBadge variant="default">v{__APP_VERSION__}</StatusBadge>
        </Split>

        <M.Stack px="sm" gap="sm">
          <M.Input
            component="button"
            type="button"
            pointer
            size="sm"
            w="100%"
            leftSection={<AppIcon icon={IconSearch} />}
            rightSection={<M.Kbd size="xs">{formatShortcut("K")}</M.Kbd>}
            rightSectionWidth={58}
            onClick={openSpotlight}
          >
            <M.Text size="sm" truncate="end" span>
              {t.spotlightButton}
            </M.Text>
          </M.Input>
        </M.Stack>

        <M.Stack gap={2}>
          {NAV_ITEMS.slice(0, 2).map(renderNavItem)}
          <M.Divider my={6} mx="sm" />
          {NAV_ITEMS.slice(2, 5).map(renderNavItem)}
        </M.Stack>
      </M.Stack>

      <M.Stack gap="xs" px="sm">
        <M.Divider />
        <ActionButton
          secondary
          size="sm"
          fullWidth
          justify="flex-start"
          icon={IconFileImport}
          iconSize={16}
          iconColor="blue"
          onClick={() => {
            openImportWizard();
            onNavigate();
          }}
        >
          {t.actionImport}
        </ActionButton>
        <Row>
          <ActionButton
            secondary
            size="sm"
            flex={1}
            justify="flex-start"
            className={activePage === "settings" ? "ring-active" : undefined}
            icon={IconSettings}
            iconSize={16}
            iconColor={activePage === "settings" ? "brand" : "indigo"}
            aria-current={activePage === "settings" ? "page" : undefined}
            onClick={() => navigateTo("settings")}
          >
            {t.navSettings}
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
