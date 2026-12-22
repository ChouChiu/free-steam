import { DEFAULT_ACCENT_HEX } from "@app/renderer/theme";
import * as M from "@mantine/core";
import {
  AppIcon,
  AppLogo,
  BRIGHT_TEXT,
  CopyActionIcon,
  Row,
  Split,
  StatusBadge,
  type TablerIcon,
} from "@shared/renderer/components/ui";
import { useI18n, useLang } from "@shared/renderer/i18n";
import {
  type CategoryColorName,
  formatShortcut,
  openExternalLink,
} from "@shared/renderer/lib/utils";
import type {
  AppPage,
  HealthReport,
  Language,
  SteamEnvironment,
} from "@shared/types/index.ts";
import {
  IconBrandGithub,
  IconExternalLink,
  IconInfoCircle,
  IconKeyboard,
  IconPalette,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import classes from "./SettingsPage.module.css";

const REPO_URL = "https://github.com/ChouChiu/free-steam";
const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;

export function SettingsSection({
  icon,
  color,
  title,
  fullHeight,
  children,
}: {
  icon: TablerIcon;
  color: CategoryColorName;
  title: string;
  fullHeight?: boolean;
  children: ReactNode;
}) {
  return (
    <M.Paper withBorder p="md" h={fullHeight ? "100%" : undefined}>
      <M.Stack gap="sm">
        <Row>
          <AppIcon icon={icon} size={16} color={color} />
          <M.Text fw={600} size="sm" c={BRIGHT_TEXT}>
            {title}
          </M.Text>
        </Row>
        <M.Divider />
        {children}
      </M.Stack>
    </M.Paper>
  );
}

export function AppearanceSection({
  darkTheme,
  language,
  accentHex,
  onSetTheme,
  onSetLanguage,
}: {
  darkTheme: boolean;
  language: Language;
  accentHex: string | null;
  onSetTheme: (dark: boolean) => void;
  onSetLanguage: (lang: Language) => void;
}) {
  const t = useI18n();
  const lang = useLang();
  const accentLabel =
    lang === "zh-cn"
      ? accentHex
        ? "系统主题色"
        : "默认主题色"
      : accentHex
        ? "System accent"
        : "Default accent";

  return (
    <SettingsSection
      icon={IconPalette}
      color="grape"
      title={t.settingsSectionAppearance}
    >
      <M.SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        <Split>
          <M.Text size="sm">{t.settingsTheme}</M.Text>
          <M.SegmentedControl
            size="sm"
            aria-label={t.settingsTheme}
            value={darkTheme ? "dark" : "default"}
            onChange={(value) => onSetTheme(value === "dark")}
            data={[
              { label: t.settingsDark, value: "dark" },
              { label: t.settingsLight, value: "default" },
            ]}
          />
        </Split>
        <Split>
          <M.Text size="sm">{t.settingsLanguage}</M.Text>
          <M.SegmentedControl
            size="sm"
            aria-label={t.settingsLanguage}
            value={language}
            onChange={(value) => onSetLanguage(value as Language)}
            data={[
              { label: "简体中文", value: "zh-cn" },
              { label: "English", value: "en-us" },
            ]}
          />
        </Split>
      </M.SimpleGrid>
      <M.Divider />
      <Split>
        <M.Text size="sm">{accentLabel}</M.Text>
        <Row>
          <M.ColorSwatch
            size={14}
            withShadow={false}
            color="var(--mantine-color-brand-filled)"
            aria-hidden="true"
          />
          <M.Text size="xs" ff="monospace" className="selectable">
            {accentHex ?? DEFAULT_ACCENT_HEX}
          </M.Text>
        </Row>
      </Split>
    </SettingsSection>
  );
}

export function OverviewSection({
  health,
  steamEnv,
  libraryCount,
  onNavigate,
}: {
  health: HealthReport | null;
  steamEnv: SteamEnvironment | null;
  libraryCount: number;
  onNavigate: (page: AppPage) => void;
}) {
  const t = useI18n();
  return (
    <SettingsSection
      fullHeight
      icon={IconInfoCircle}
      color="teal"
      title={t.settingsSectionOverview}
    >
      <Split gap="sm">
        <M.Text size="xs" className={classes.noShrink}>
          {t.settingsOverviewBackend}
        </M.Text>
        <Row miw={0}>
          <StatusBadge
            size="sm"
            variant="dot"
            color={health?.active_backend_ready ? "teal" : "yellow"}
          >
            {health?.active_backend_name ?? t.navBackends}
          </StatusBadge>
          <M.Anchor
            component="button"
            type="button"
            size="xs"
            className={classes.noShrink}
            onClick={() => onNavigate("backends")}
          >
            {t.navBackends}
          </M.Anchor>
        </Row>
      </Split>
      <M.Divider />
      <Split gap="sm">
        <M.Text size="xs" className={classes.noShrink}>
          {t.backendsSteamRoot}
        </M.Text>
        <Row gap={6} miw={0}>
          <M.Text size="xs" ff="monospace" lineClamp={1} className="selectable">
            {steamEnv?.root_dir || t.backendsNotDetected}
          </M.Text>
          {steamEnv?.root_dir && (
            <CopyActionIcon
              value={steamEnv.root_dir}
              label={t.backendsCopyPath}
              copiedLabel={t.backendsPathCopied}
            />
          )}
          <StatusBadge
            size="sm"
            variant="dot"
            color={health?.steam_running ? "teal" : "gray"}
            className={classes.noShrink}
          >
            {health?.steam_running ? t.steamRunning : t.steamStopped}
          </StatusBadge>
        </Row>
      </Split>
      <M.Divider />
      <Split>
        <M.Text size="xs">
          {t.settingsOverviewLibrary} / {t.settingsOverviewSources}
        </M.Text>
        <Row>
          <M.Anchor
            component="button"
            type="button"
            size="xs"
            fw={600}
            onClick={() => onNavigate("library")}
          >
            {libraryCount} {t.libCountSuffix}
          </M.Anchor>
          <M.Divider orientation="vertical" my={2} />
          <M.Anchor
            component="button"
            type="button"
            size="xs"
            fw={600}
            onClick={() => onNavigate("sources")}
          >
            {health?.enabled_source_count ?? 0} {t.footerSourcesSuffix}
          </M.Anchor>
        </Row>
      </Split>
      <M.Divider />
      <Split>
        <M.Text size="xs">{t.settingsOverviewVersion}</M.Text>
        <M.Text size="xs" ff="monospace">
          Free Steam v{__APP_VERSION__}
        </M.Text>
      </Split>
    </SettingsSection>
  );
}

export function ShortcutsSection() {
  const t = useI18n();
  const shortcuts = [
    { keyLabel: formatShortcut("K"), description: t.spotlightButton },
    { keyLabel: formatShortcut("F"), description: t.shortcutFocusSearch },
    { keyLabel: formatShortcut("R"), description: t.actionRefresh },
    { keyLabel: `${formatShortcut("1")}–6`, description: t.spotlightGroupNav },
    { keyLabel: "Esc", description: t.shortcutCloseInspector },
  ];

  return (
    <SettingsSection
      fullHeight
      icon={IconKeyboard}
      color="violet"
      title={t.settingsSectionShortcuts}
    >
      <M.SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
        {shortcuts.map((shortcut) => (
          <Split
            key={shortcut.keyLabel}
            px={8}
            py={6}
            className={classes.shortcutChip}
          >
            <M.Text size="xs" lineClamp={1}>
              {shortcut.description}
            </M.Text>
            <M.Kbd
              size="xs"
              className={`${classes.noShrink} ${classes.nowrap}`}
            >
              {shortcut.keyLabel}
            </M.Kbd>
          </Split>
        ))}
      </M.SimpleGrid>
    </SettingsSection>
  );
}

export function AboutSection() {
  const t = useI18n();
  return (
    <SettingsSection
      icon={IconBrandGithub}
      color="brand"
      title={t.settingsSectionAbout}
    >
      <Split gap="sm">
        <Row gap="sm">
          <AppLogo size={28} />
          <M.Text fw={600} size="sm" c={BRIGHT_TEXT}>
            {t.appTitle}
          </M.Text>
          <StatusBadge variant="default">v{__APP_VERSION__}</StatusBadge>
        </Row>
        <StatusBadge variant="default" color="brand">
          AGPL-3.0
        </StatusBadge>
      </Split>
      <M.Divider />
      <Split gap="sm">
        <M.Text size="xs" className={classes.noShrink}>
          {t.settingsAboutRepo}
        </M.Text>
        <M.Anchor
          href={REPO_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => openExternalLink(REPO_URL, event)}
          size="xs"
          ff="monospace"
          className={classes.externalAnchor}
        >
          {REPO_URL}
          <AppIcon icon={IconExternalLink} size={11} />
        </M.Anchor>
      </Split>
      <M.Divider />
      <Split gap="sm">
        <M.Text size="xs" className={classes.noShrink}>
          {t.settingsAboutLicense}
        </M.Text>
        <M.Anchor
          href={LICENSE_URL}
          target="_blank"
          rel="noreferrer"
          onClick={(event) => openExternalLink(LICENSE_URL, event)}
          size="xs"
          className={classes.externalAnchor}
        >
          GNU AGPL-3.0-or-later
          <AppIcon icon={IconExternalLink} size={11} />
        </M.Anchor>
      </Split>
    </SettingsSection>
  );
}
