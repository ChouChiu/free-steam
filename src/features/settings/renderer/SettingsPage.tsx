import "@mantine/core/styles/PasswordInput.css";
import { useSteamEnvQuery } from "@features/backends/renderer";
import { useLibraryCount } from "@features/library/renderer";
import { useShellStore } from "@features/shell/renderer";
import * as M from "@mantine/core";
import { useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import {
  ActionButton,
  AppIcon,
  PageFrame,
  PathPickerInput,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import {
  openExternalLink,
  useSystemAccentStore,
} from "@shared/renderer/lib/utils";
import {
  IconCheck,
  IconExternalLink,
  IconFolder,
  IconSettings,
  IconWorldCog,
} from "@tabler/icons-react";
import { useEffect, useMemo } from "react";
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
import classes from "./SettingsPage.module.css";
import {
  AboutSection,
  AppearanceSection,
  OverviewSection,
  SettingsSection,
  ShortcutsSection,
} from "./SettingsSections";

const GITHUB_TOKEN_URL =
  "https://github.com/settings/tokens/new?description=FreeSteam";

export function SettingsPage() {
  const t = useI18n();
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
    name: "app-settings",
    initialValues,
    validate,
  });
  const isDirty = form.useDirty();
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

  return (
    <form onSubmit={handleSubmit} className={classes.form}>
      <PageFrame
        icon={IconSettings}
        color="indigo"
        title={t.settingsTitle}
        maw={1080}
        footer={
          <M.ActionBar
            opened={isDirty}
            shadow="md"
            position={{ bottom: 52, left: isCompact ? 0 : 244, right: 0 }}
            aria-label={t.settingsUnsavedChanges}
            announcement={t.settingsUnsavedChanges}
          >
            <M.Text size="sm" fw={500} className={classes.nowrap}>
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
          <AppearanceSection
            darkTheme={settings.dark_theme}
            language={settings.language}
            accentHex={accentHex}
            onSetTheme={(dark) => setTheme.mutate(dark)}
            onSetLanguage={(language) => setLanguage.mutate(language)}
          />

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
                    className={classes.externalAnchor}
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
            <OverviewSection
              health={health}
              steamEnv={steamEnv}
              libraryCount={libraryCount}
              onNavigate={setActivePage}
            />
            <ShortcutsSection />
          </M.SimpleGrid>

          <AboutSection />
        </M.Stack>
      </PageFrame>
    </form>
  );
}
