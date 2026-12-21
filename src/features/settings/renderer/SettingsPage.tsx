import { useSteamEnvQuery } from "@features/backends/renderer";
import { useLibraryCount } from "@features/library/renderer";
import {
  ActionBar,
  Anchor,
  Button,
  Divider,
  Paper,
  PasswordInput,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from "@mantine/core";
import { useForm } from "@mantine/form";
import { useMediaQuery } from "@mantine/hooks";
import { PageHeader } from "@shared/renderer/components/PageHeader";
import { PathPickerInput } from "@shared/renderer/components/PathPickerInput";
import { SmoothScrollArea } from "@shared/renderer/components/SmoothScrollArea";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import { openExternalLink } from "@shared/renderer/lib/desktop";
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
} from "./queries";
import classes from "./SettingsPage.module.css";
import {
  AppearanceSection,
  SectionTitle,
  ShortcutsSection,
  SystemHealthSection,
} from "./SettingsSections";

export function SettingsPage() {
  const t = useI18n();
  const isCompact = useMediaQuery("(max-width: 48em)") ?? false;
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const { data: healthReport = null } = useHealthReportQuery();
  const { data: libraryCount = 0 } = useLibraryCount();
  const { data: steamEnv = null } = useSteamEnvQuery();

  const saveSettings = useSaveSettingsMutation();
  const setTheme = useSetThemeMutation();
  const setLanguage = useSetLanguageMutation();

  const validate = useMemo(
    () =>
      createSettingsValidator({
        settingsValidationProxy: t.settingsValidationProxy,
        settingsValidationMirror: t.settingsValidationMirror,
      }),
    [t.settingsValidationMirror, t.settingsValidationProxy],
  );

  const form = useForm<SettingsFormValues>({
    mode: "uncontrolled",
    initialValues: {
      steam_path_override: settings.steam_path_override ?? "",
      greenluma_dir: settings.greenluma_dir ?? "",
      export_dir: settings.export_dir ?? "",
      proxy_url: settings.proxy_url ?? "",
      github_mirror: settings.github_mirror ?? "",
      github_token: settings.github_token ?? "",
    },
    validate,
  });

  const { initialize } = form;
  useEffect(() => {
    initialize({
      steam_path_override: settings.steam_path_override ?? "",
      greenluma_dir: settings.greenluma_dir ?? "",
      export_dir: settings.export_dir ?? "",
      proxy_url: settings.proxy_url ?? "",
      github_mirror: settings.github_mirror ?? "",
      github_token: settings.github_token ?? "",
    });
  }, [
    initialize,
    settings.export_dir,
    settings.github_mirror,
    settings.github_token,
    settings.greenluma_dir,
    settings.proxy_url,
    settings.steam_path_override,
  ]);

  const handleSubmit = form.onSubmit(async (values) => {
    const typed = values as SettingsFormValues;
    await saveSettings.mutateAsync({
      ...typed,
      dark_theme: settings.dark_theme,
      language: settings.language,
    });
    form.resetDirty(typed);
  });

  const isDirty = form.isDirty();

  return (
    <form onSubmit={handleSubmit} className={classes.form}>
      <Stack
        h="100%"
        gap="md"
        pt="md"
        px="md"
        pb={0}
        maw={1080}
        w="100%"
        mx="auto"
      >
        <PageHeader
          icon={<IconSettings size={18} color={iconColor("indigo")} />}
          color="indigo"
          title={t.settingsTitle}
          subtitle={t.settingsSubtitle}
        />

        <SmoothScrollArea flex={1} mih={0}>
          <Stack gap="md" pb={76}>
            <AppearanceSection
              darkTheme={settings.dark_theme}
              language={settings.language}
              onChangeTheme={(isDark) => setTheme.mutate(isDark)}
              onChangeLanguage={(lang) => setLanguage.mutate(lang)}
            />

            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
              <Paper withBorder p="md" h="100%">
                <Stack gap="sm">
                  <SectionTitle
                    icon={
                      <IconFolder
                        size={16}
                        color={iconColor("blue")}
                        aria-hidden="true"
                      />
                    }
                    title={t.settingsSectionPaths}
                  />
                  <Divider />
                  <PathPickerInput
                    label={t.settingsSteamPath}
                    description={t.settingsSteamPathDesc}
                    placeholder="~/.local/share/Steam"
                    {...form.getInputProps("steam_path_override")}
                  />
                  <PathPickerInput
                    label={t.settingsGreenlumaDir}
                    placeholder="C:\GreenLuma"
                    {...form.getInputProps("greenluma_dir")}
                  />
                  <PathPickerInput
                    label={t.settingsExportDir}
                    placeholder="~/.local/share/free-steam/exports"
                    {...form.getInputProps("export_dir")}
                  />
                </Stack>
              </Paper>

              <Paper withBorder p="md" h="100%">
                <Stack gap="sm">
                  <SectionTitle
                    icon={
                      <IconWorldCog
                        size={16}
                        color={iconColor("cyan")}
                        aria-hidden="true"
                      />
                    }
                    title={t.settingsSectionNetwork}
                  />
                  <Divider />
                  <TextInput
                    label={t.settingsProxy}
                    description={t.settingsProxyDesc}
                    placeholder="http://127.0.0.1:7890"
                    {...form.getInputProps("proxy_url")}
                  />
                  <TextInput
                    label={t.settingsMirror}
                    placeholder="https://gh-proxy.org/"
                    {...form.getInputProps("github_mirror")}
                  />
                  <PasswordInput
                    label={t.settingsToken}
                    placeholder="ghp_..."
                    description={
                      <Anchor
                        href="https://github.com/settings/tokens/new?description=FreeSteam"
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) =>
                          openExternalLink(
                            "https://github.com/settings/tokens/new?description=FreeSteam",
                            e,
                          )
                        }
                        size="xs"
                        className={classes.inlineAnchor}
                      >
                        {t.settingsGetGithubToken}
                        <IconExternalLink size={11} aria-hidden="true" />
                      </Anchor>
                    }
                    {...form.getInputProps("github_token")}
                  />
                </Stack>
              </Paper>
            </SimpleGrid>

            <SimpleGrid cols={{ base: 1, lg: 2 }} spacing="md">
              <SystemHealthSection
                healthReport={healthReport}
                steamEnv={steamEnv}
                libraryCount={libraryCount}
              />
              <ShortcutsSection />
            </SimpleGrid>
          </Stack>
        </SmoothScrollArea>
      </Stack>

      <ActionBar
        opened={isDirty}
        shadow="md"
        position={{ bottom: 52, left: isCompact ? 0 : 244, right: 0 }}
        aria-label={t.settingsUnsavedChanges}
        announcement={t.settingsUnsavedChanges}
      >
        <Text size="sm" fw={500} className={classes.nowrap}>
          {t.settingsUnsavedChanges}
        </Text>
        <ActionBar.Divider />
        <Button
          size="compact-sm"
          variant="default"
          type="button"
          onClick={() => form.reset()}
        >
          {t.settingsResetChanges}
        </Button>
        <Button
          size="compact-sm"
          type="submit"
          loading={saveSettings.isPending}
          leftSection={<IconCheck size={14} aria-hidden="true" />}
        >
          {t.settingsSave}
        </Button>
      </ActionBar>
    </form>
  );
}
