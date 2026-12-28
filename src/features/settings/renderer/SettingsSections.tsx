import * as M from "@mantine/core";
import {
  AppIcon,
  BRIGHT_TEXT,
  CopyActionIcon,
  Row,
  SECONDARY_TEXT,
  Split,
  StatusBadge,
  type TablerIcon,
} from "@shared/renderer/components/ui";
import { useI18n, useLang } from "@shared/renderer/i18n";
import type { CategoryColorName } from "@shared/renderer/lib/utils";
import { DEFAULT_ACCENT_HEX } from "@shared/renderer/themeTokens";
import type {
  AppPage,
  HealthReport,
  Language,
  SteamEnvironment,
} from "@shared/types/index.ts";
import {
  IconAlertTriangle,
  IconCheck,
  IconCircleDashed,
  IconInfoCircle,
  IconPalette,
  IconPlayerPlay,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import classes from "./SettingsPage.module.css";

export { AboutSection, ShortcutsSection } from "./SettingsMetaSections";

export function SettingsSection({
  icon,
  color = "brand",
  title,
  fullHeight,
  children,
}: {
  icon: TablerIcon;
  color?: CategoryColorName;
  title: string;
  fullHeight?: boolean;
  children: ReactNode;
}) {
  return (
    <M.Paper withBorder p="md" h={fullHeight ? "100%" : undefined}>
      <M.Stack gap="sm">
        <Row gap="xs">
          <span className={classes.mutedIcon}>
            <AppIcon icon={icon} size={16} color={color} />
          </span>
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
      color="brand"
      title={t.settingsSectionAppearance}
    >
      <M.SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        <Split>
          <M.Text size="sm" c={SECONDARY_TEXT}>
            {t.settingsTheme}
          </M.Text>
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
          <M.Text size="sm" c={SECONDARY_TEXT}>
            {t.settingsLanguage}
          </M.Text>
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
        <M.Text size="sm" c={SECONDARY_TEXT}>
          {accentLabel}
        </M.Text>
        <Row gap="xs">
          <M.ColorSwatch
            size={14}
            radius="xs"
            withShadow={false}
            color="var(--mantine-color-brand-filled)"
            aria-hidden="true"
          />
          <M.Text
            size="xs"
            ff="monospace"
            c={BRIGHT_TEXT}
            className="selectable"
          >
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
        <M.Text size="xs" c={SECONDARY_TEXT} className={classes.noShrink}>
          {t.settingsOverviewBackend}
        </M.Text>
        <Row miw={0}>
          <StatusBadge
            size="sm"
            variant="outline"
            color={health?.active_backend_ready ? "teal" : "yellow"}
            leftSection={
              <AppIcon
                icon={
                  health?.active_backend_ready ? IconCheck : IconAlertTriangle
                }
                size={11}
              />
            }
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
        <M.Text size="xs" c={SECONDARY_TEXT} className={classes.noShrink}>
          {t.backendsSteamRoot}
        </M.Text>
        <Row gap="xs" miw={0}>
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
            variant={health?.steam_running ? "outline" : "default"}
            color={health?.steam_running ? "teal" : undefined}
            leftSection={
              <AppIcon
                icon={health?.steam_running ? IconPlayerPlay : IconCircleDashed}
                size={11}
              />
            }
            className={classes.noShrink}
          >
            {health?.steam_running ? t.steamRunning : t.steamStopped}
          </StatusBadge>
        </Row>
      </Split>
      <M.Divider />
      <Split>
        <M.Text size="xs" c={SECONDARY_TEXT}>
          {t.settingsOverviewLibrary} / {t.settingsOverviewSources}
        </M.Text>
        <Row>
          <M.Anchor
            component="button"
            type="button"
            size="xs"
            fw={500}
            ff="monospace"
            onClick={() => onNavigate("library")}
          >
            {libraryCount} {t.libCountSuffix}
          </M.Anchor>
          <M.Divider orientation="vertical" my={2} />
          <M.Anchor
            component="button"
            type="button"
            size="xs"
            fw={500}
            ff="monospace"
            onClick={() => onNavigate("sources")}
          >
            {health?.enabled_source_count ?? 0} {t.footerSourcesSuffix}
          </M.Anchor>
        </Row>
      </Split>
      <M.Divider />
      <Split>
        <M.Text size="xs" c={SECONDARY_TEXT}>
          {t.settingsOverviewVersion}
        </M.Text>
        <M.Text size="xs" ff="monospace" c={BRIGHT_TEXT}>
          Free Steam v{__APP_VERSION__}
        </M.Text>
      </Split>
    </SettingsSection>
  );
}
