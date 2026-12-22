import { DEFAULT_ACCENT_HEX } from "@app/renderer/theme";
import { useSteamEnvQuery } from "@features/backends/renderer";
import { useLibraryCount } from "@features/library/renderer";
import { useShellStore } from "@features/shell/renderer";
import * as M from "@mantine/core";
import { useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import {
  ActionButton,
  AppIcon,
  AppLogo,
  BRIGHT_TEXT,
  CopyActionIcon,
  PageFrame,
  PathPickerInput,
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
  useSystemAccentStore,
} from "@shared/renderer/lib/utils";
import type { Language } from "@shared/types/index.ts";
import {
  IconBrandGithub,
  IconCheck,
  IconExternalLink,
  IconFolder,
  IconInfoCircle,
  IconKeyboard,
  IconPalette,
  IconSettings,
  IconWorldCog,
} from "@tabler/icons-react";
import { type ReactNode, useEffect, useMemo } from "react";
import {
  createSettingsValidator,
  type SettingsFormValues,
} from "../shared/settingsSchema";
import {
  DEFAULT_SETTINGS,
  useHealthReportQuery,
  useSaveSettingsMutation,
  useSetLanguageMutation,
  useSetThemeMutation,
  useSettingsQuery,
} from ".";

const GITHUB_TOKEN_URL =
  "https://github.com/settings/tokens/new?description=FreeSteam";
const REPO_URL = "https://github.com/ChouChiu/free-steam";
const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`;

function SettingsSection({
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

export function SettingsPage() {
  const t = useI18n();
  const lang = useLang();
  const isCompact = useMediaQuery("(max-width: 48em)") ?? false;

  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const { data: health = null } = useHealthReportQuery();
  const { data: libraryCount = 0 } = useLibraryCount();
  const { data: steamEnv = null } = useSteamEnvQuery();
  const setActivePage = useShellStore((state) => state.setActivePage);
  const accentHex = useSystemAccentStore((state) => state.accentHex);

  const saveSettings = useSaveSettingsMutation();
  const setTheme = useSetThemeMutation();
  const setLanguage = useSetLanguageMutation();

  const validate = useMemo(() => createSettingsValidator(t), [t]);
  const initialValues = useMemo<SettingsFormValues>(
    () => ({
      steam_path_override: settings.steam_path_override ?? "",
      greenluma_dir: settings.greenluma_dir ?? "",
      export_dir: settings.export_dir ?? "",
      proxy_url: settings.proxy_url ?? "",
      github_mirror: settings.github_mirror ?? "",
      github_token: settings.github_token ?? "",
    }),
    [
      settings.export_dir,
      settings.github_mirror,
      settings.github_token,
      settings.greenluma_dir,
      settings.proxy_url,
      settings.steam_path_override,
    ],
  );

  const form = useForm<SettingsFormValues>({
    mode: "uncontrolled",
    initialValues,
    validate,
  });
  const { initialize } = form;
  useEffect(() => initialize(initialValues), [initialize, initialValues]);

  const handleSubmit = form.onSubmit(async (values) => {
    await saveSettings.mutateAsync({
      ...values,
      dark_theme: settings.dark_theme,
      language: settings.language,
    });
    form.resetDirty(values);
  });

  const shortcuts = [
    { keyLabel: formatShortcut("K"), description: t.spotlightButton },
    { keyLabel: formatShortcut("F"), description: t.shortcutFocusSearch },
    { keyLabel: formatShortcut("R"), description: t.actionRefresh },
    { keyLabel: `${formatShortcut("1")}–6`, description: t.spotlightGroupNav },
    { keyLabel: "Esc", description: t.shortcutCloseInspector },
  ];

  const pathFields: {
    name: keyof SettingsFormValues;
    label: string;
    placeholder: string;
    description?: string;
  }[] = [
    {
      name: "steam_path_override",
      label: t.settingsSteamPath,
      placeholder: "~/.local/share/Steam",
      description: t.settingsSteamPathDesc,
    },
    {
      name: "greenluma_dir",
      label: t.settingsGreenlumaDir,
      placeholder: "C:\\GreenLuma",
    },
    {
      name: "export_dir",
      label: t.settingsExportDir,
      placeholder: "~/.local/share/free-steam/exports",
    },
  ];

  const accentLabel =
    lang === "zh-cn"
      ? accentHex
        ? "系统主题色"
        : "默认主题色"
      : accentHex
        ? "System accent"
        : "Default accent";

  return (
    <form onSubmit={handleSubmit} style={{ height: "100%" }}>
      <PageFrame
        icon={IconSettings}
        color="indigo"
        title={t.settingsTitle}
        subtitle={t.settingsSubtitle}
        maw={1080}
        footer={
          <M.ActionBar
            opened={form.isDirty()}
            shadow="md"
            position={{ bottom: 52, left: isCompact ? 0 : 244, right: 0 }}
            aria-label={t.settingsUnsavedChanges}
            announcement={t.settingsUnsavedChanges}
          >
            <M.Text size="sm" fw={500} style={{ whiteSpace: "nowrap" }}>
              {t.settingsUnsavedChanges}
            </M.Text>
            <M.ActionBar.Divider />
            <ActionButton
              secondary
              size="compact-sm"
              onClick={() => form.reset()}
            >
              {t.settingsResetChanges}
            </ActionButton>
            <ActionButton
              size="compact-sm"
              type="submit"
              icon={IconCheck}
              iconSize={14}
              loading={saveSettings.isPending}
            >
              {t.settingsSave}
            </ActionButton>
          </M.ActionBar>
        }
      >
        <M.Stack gap="md" pb={76}>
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
                  value={settings.dark_theme ? "dark" : "default"}
                  onChange={(value) => setTheme.mutate(value === "dark")}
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
                  value={settings.language}
                  onChange={(value) => setLanguage.mutate(value as Language)}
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

          <M.SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
            <SettingsSection
              fullHeight
              icon={IconFolder}
              color="blue"
              title={t.settingsSectionPaths}
            >
              {pathFields.map((field) => (
                <PathPickerInput
                  key={field.name}
                  label={field.label}
                  description={field.description}
                  placeholder={field.placeholder}
                  {...form.getInputProps(field.name)}
                />
              ))}
            </SettingsSection>

            <SettingsSection
              fullHeight
              icon={IconWorldCog}
              color="cyan"
              title={t.settingsSectionNetwork}
            >
              <M.TextInput
                label={t.settingsProxy}
                description={t.settingsProxyDesc}
                placeholder="http://127.0.0.1:7890"
                {...form.getInputProps("proxy_url")}
              />
              <M.TextInput
                label={t.settingsMirror}
                placeholder="https://gh-proxy.org/"
                {...form.getInputProps("github_mirror")}
              />
              <M.PasswordInput
                label={t.settingsToken}
                placeholder="ghp_..."
                description={
                  <M.Anchor
                    href={GITHUB_TOKEN_URL}
                    target="_blank"
                    rel="noreferrer"
                    onClick={(event) =>
                      openExternalLink(GITHUB_TOKEN_URL, event)
                    }
                    size="xs"
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                    }}
                  >
                    {t.settingsGetGithubToken}
                    <AppIcon icon={IconExternalLink} size={11} />
                  </M.Anchor>
                }
                {...form.getInputProps("github_token")}
              />
            </SettingsSection>
          </M.SimpleGrid>

          <M.SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
            <SettingsSection
              fullHeight
              icon={IconInfoCircle}
              color="teal"
              title={t.settingsSectionOverview}
            >
              <Split gap="sm">
                <M.Text size="xs" className="no-shrink">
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
                    className="no-shrink"
                    onClick={() => setActivePage("backends")}
                  >
                    {t.navBackends}
                  </M.Anchor>
                </Row>
              </Split>
              <M.Divider />
              <Split gap="sm">
                <M.Text size="xs" className="no-shrink">
                  {t.backendsSteamRoot}
                </M.Text>
                <Row gap={6} miw={0}>
                  <M.Text
                    size="xs"
                    ff="monospace"
                    lineClamp={1}
                    className="selectable"
                  >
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
                    className="no-shrink"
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
                    onClick={() => setActivePage("library")}
                  >
                    {libraryCount} {t.libCountSuffix}
                  </M.Anchor>
                  <M.Divider orientation="vertical" my={2} />
                  <M.Anchor
                    component="button"
                    type="button"
                    size="xs"
                    fw={600}
                    onClick={() => setActivePage("sources")}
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
                    style={{
                      borderRadius: "var(--mantine-radius-sm)",
                      background: "var(--mantine-color-surface-sunken)",
                    }}
                  >
                    <M.Text size="xs" lineClamp={1}>
                      {shortcut.description}
                    </M.Text>
                    <M.Kbd
                      size="xs"
                      className="no-shrink"
                      style={{ whiteSpace: "nowrap" }}
                    >
                      {shortcut.keyLabel}
                    </M.Kbd>
                  </Split>
                ))}
              </M.SimpleGrid>
            </SettingsSection>
          </M.SimpleGrid>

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
              <StatusBadge variant="light" color="brand">
                AGPL-3.0
              </StatusBadge>
            </Split>
            <M.Divider />
            <Split gap="sm">
              <M.Text size="xs" className="no-shrink">
                {t.settingsAboutRepo}
              </M.Text>
              <M.Anchor
                href={REPO_URL}
                target="_blank"
                rel="noreferrer"
                onClick={(event) => openExternalLink(REPO_URL, event)}
                size="xs"
                ff="monospace"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                {REPO_URL}
                <AppIcon icon={IconExternalLink} size={11} />
              </M.Anchor>
            </Split>
            <M.Divider />
            <Split gap="sm">
              <M.Text size="xs" className="no-shrink">
                {t.settingsAboutLicense}
              </M.Text>
              <M.Anchor
                href={LICENSE_URL}
                target="_blank"
                rel="noreferrer"
                onClick={(event) => openExternalLink(LICENSE_URL, event)}
                size="xs"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                }}
              >
                GNU AGPL-3.0-or-later
                <AppIcon icon={IconExternalLink} size={11} />
              </M.Anchor>
            </Split>
          </SettingsSection>
        </M.Stack>
      </PageFrame>
    </form>
  );
}
