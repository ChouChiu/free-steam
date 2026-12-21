import { DEFAULT_ACCENT_HEX } from "@app/renderer/theme";
import { useShellStore } from "@features/shell/renderer";
import {
  ActionIcon,
  Anchor,
  Badge,
  ColorSwatch,
  CopyButton,
  Divider,
  Group,
  Kbd,
  Paper,
  SegmentedControl,
  SimpleGrid,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { useI18n, useLang } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import { formatShortcut } from "@shared/renderer/lib/platform";
import { useSystemAccentStore } from "@shared/renderer/lib/systemAccent";
import type {
  HealthReport,
  Language,
  SteamEnvironment,
} from "@shared/types/index.ts";
import {
  IconCheck,
  IconCopy,
  IconInfoCircle,
  IconKeyboard,
  IconPalette,
} from "@tabler/icons-react";
import type { ReactNode } from "react";
import classes from "./SettingsPage.module.css";

export function SectionTitle({
  icon,
  title,
}: {
  icon: ReactNode;
  title: string;
}) {
  return (
    <Group gap="xs" wrap="nowrap">
      {icon}
      <Text fw={600} size="sm" c="var(--mantine-color-bright)">
        {title}
      </Text>
    </Group>
  );
}

export function AppearanceSection({
  darkTheme,
  language,
  onChangeTheme,
  onChangeLanguage,
}: {
  darkTheme: boolean;
  language: Language;
  onChangeTheme: (isDark: boolean) => void;
  onChangeLanguage: (lang: Language) => void;
}) {
  const t = useI18n();
  const lang = useLang();
  const accentHex = useSystemAccentStore((s) => s.accentHex);
  const effectiveHex = accentHex ?? DEFAULT_ACCENT_HEX;
  const accentLabel =
    lang === "zh-cn"
      ? accentHex
        ? "系统主题色"
        : "默认主题色"
      : accentHex
        ? "System accent"
        : "Default accent";
  return (
    <Paper withBorder p="md">
      <Stack gap="sm">
        <SectionTitle
          icon={
            <IconPalette
              size={16}
              color={iconColor("grape")}
              aria-hidden="true"
            />
          }
          title={t.settingsSectionAppearance}
        />
        <Divider />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm">{t.settingsTheme}</Text>
            <SegmentedControl
              size="sm"
              aria-label={t.settingsTheme}
              value={darkTheme ? "dark" : "default"}
              onChange={(v) => onChangeTheme(v === "dark")}
              data={[
                { label: t.settingsDark, value: "dark" },
                { label: t.settingsLight, value: "default" },
              ]}
            />
          </Group>
          <Group justify="space-between" wrap="nowrap">
            <Text size="sm">{t.settingsLanguage}</Text>
            <SegmentedControl
              size="sm"
              aria-label={t.settingsLanguage}
              value={language}
              onChange={(v) => onChangeLanguage(v as Language)}
              data={[
                { label: "简体中文", value: "zh-cn" },
                { label: "English", value: "en-us" },
              ]}
            />
          </Group>
        </SimpleGrid>
        <Divider />
        <Group justify="space-between" wrap="nowrap">
          <Text size="sm">{accentLabel}</Text>
          <Group gap="xs" wrap="nowrap">
            <ColorSwatch
              size={14}
              withShadow={false}
              color="var(--mantine-color-brand-filled)"
              aria-hidden="true"
            />
            <Text size="xs" ff="monospace" className="selectable">
              {effectiveHex}
            </Text>
          </Group>
        </Group>
      </Stack>
    </Paper>
  );
}

export function SystemHealthSection({
  healthReport,
  steamEnv,
  libraryCount,
}: {
  healthReport: HealthReport | null;
  steamEnv: SteamEnvironment | null;
  libraryCount: number;
}) {
  const t = useI18n();
  const setActivePage = useShellStore((s) => s.setActivePage);

  return (
    <Paper withBorder p="md" h="100%">
      <Stack gap="sm">
        <SectionTitle
          icon={
            <IconInfoCircle
              size={16}
              color={iconColor("teal")}
              aria-hidden="true"
            />
          }
          title={t.settingsSectionOverview}
        />
        <Divider />

        <Group justify="space-between" wrap="nowrap" gap="sm">
          <Text size="xs" className={classes.noShrink}>
            {t.settingsOverviewBackend}
          </Text>
          <Group gap="xs" wrap="nowrap" miw={0}>
            <Badge
              size="sm"
              variant="dot"
              color={healthReport?.active_backend_ready ? "teal" : "yellow"}
            >
              {healthReport?.active_backend_name ?? t.navBackends}
            </Badge>
            <Anchor
              component="button"
              type="button"
              size="xs"
              className={classes.noShrink}
              onClick={() => setActivePage("backends")}
            >
              {t.navBackends}
            </Anchor>
          </Group>
        </Group>

        <Divider />

        <Group justify="space-between" wrap="nowrap" gap="sm">
          <Text size="xs" className={classes.noShrink}>
            {t.backendsSteamRoot}
          </Text>
          <Group gap={6} wrap="nowrap" miw={0}>
            <Text size="xs" ff="monospace" lineClamp={1} className="selectable">
              {steamEnv?.root_dir || t.backendsNotDetected}
            </Text>
            {steamEnv?.root_dir ? (
              <CopyButton value={steamEnv.root_dir}>
                {({ copied, copy }) => (
                  <Tooltip
                    label={copied ? t.backendsPathCopied : t.backendsCopyPath}
                  >
                    <ActionIcon
                      size="xs"
                      variant="default"
                      color={copied ? "teal" : undefined}
                      aria-label={t.backendsCopyPath}
                      className={classes.noShrink}
                      onClick={copy}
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
            ) : null}
            <Badge
              size="sm"
              variant="dot"
              color={healthReport?.steam_running ? "teal" : "gray"}
              className={classes.noShrink}
            >
              {healthReport?.steam_running ? t.steamRunning : t.steamStopped}
            </Badge>
          </Group>
        </Group>

        <Divider />

        <Group justify="space-between" wrap="nowrap">
          <Text size="xs">
            {t.settingsOverviewLibrary} / {t.settingsOverviewSources}
          </Text>
          <Group gap="xs" wrap="nowrap">
            <Anchor
              component="button"
              type="button"
              size="xs"
              fw={600}
              onClick={() => setActivePage("library")}
            >
              {libraryCount} {t.libCountSuffix}
            </Anchor>
            <Divider orientation="vertical" my={2} />
            <Anchor
              component="button"
              type="button"
              size="xs"
              fw={600}
              onClick={() => setActivePage("sources")}
            >
              {healthReport?.enabled_source_count ?? 0} {t.footerSourcesSuffix}
            </Anchor>
          </Group>
        </Group>

        <Divider />

        <Group justify="space-between" wrap="nowrap">
          <Text size="xs">{t.settingsOverviewVersion}</Text>
          <Text size="xs" ff="monospace">
            Free Steam v{__APP_VERSION__}
          </Text>
        </Group>
      </Stack>
    </Paper>
  );
}

export function ShortcutsSection() {
  const t = useI18n();
  const shortcutRows = [
    { key: formatShortcut("K"), label: t.spotlightButton },
    { key: formatShortcut("F"), label: t.shortcutFocusSearch },
    { key: formatShortcut("R"), label: t.actionRefresh },
    { key: `${formatShortcut("1")}–6`, label: t.spotlightGroupNav },
    { key: "Esc", label: t.shortcutCloseInspector },
  ];

  return (
    <Paper withBorder p="md" h="100%">
      <Stack gap="sm">
        <SectionTitle
          icon={
            <IconKeyboard
              size={16}
              color={iconColor("violet")}
              aria-hidden="true"
            />
          }
          title={t.settingsSectionShortcuts}
        />
        <Divider />
        <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs">
          {shortcutRows.map((row) => (
            <Group
              key={row.key}
              justify="space-between"
              wrap="nowrap"
              px={8}
              py={6}
              className={classes.shortcutRow}
            >
              <Text size="xs" lineClamp={1}>
                {row.label}
              </Text>
              <Kbd
                size="xs"
                className={`${classes.nowrap} ${classes.noShrink}`}
              >
                {row.key}
              </Kbd>
            </Group>
          ))}
        </SimpleGrid>
      </Stack>
    </Paper>
  );
}
