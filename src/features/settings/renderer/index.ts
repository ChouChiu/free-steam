import {
  api,
  backendsKeys,
  libraryKeys,
  settingsKeys,
  useAppMutation,
  useAppQuery,
} from "@shared/renderer/lib/query";
import { showToast } from "@shared/renderer/lib/utils";
import type { AppConfig, SettingsPatch } from "@shared/types/index.ts";
import { useQueryClient } from "@tanstack/react-query";

export { settingsKeys };

export const DEFAULT_SETTINGS: AppConfig = {
  active_backend: "slsteam_moon",
  steam_path_override: null,
  greenluma_dir: null,
  export_dir: null,
  proxy_url: null,
  github_mirror: null,
  github_token: null,
  language: "zh-cn",
  dark_theme: true,
  sources: [],
};

export const useSettingsQuery = () =>
  useAppQuery(settingsKeys.settings, () => api().settings.get());

export const useShellPreferencesQuery = () =>
  useAppQuery(settingsKeys.settings, () => api().settings.get(), 60_000, {
    select: (config) => ({
      dark_theme: config.dark_theme,
      language: config.language,
    }),
  });

export const useHealthReportQuery = () =>
  useAppQuery(
    settingsKeys.healthReport,
    () => api().settings.getHealthReport(),
    30_000,
  );

export const useSaveSettingsMutation = () =>
  useAppMutation({
    mutationFn: (patch: SettingsPatch) => api().settings.save(patch),
    invalidate: [
      settingsKeys.healthReport,
      backendsKeys.steamEnv,
      backendsKeys.backends,
      libraryKeys.library,
    ],
    onSuccess: (updated, _variables, { queryClient, t }) => {
      queryClient.setQueryData(settingsKeys.settings, updated);
      showToast("success", t.settingsSaved);
    },
  });

function usePatchSettingsMutation<TVariables = void>(
  buildPatch: (
    current: AppConfig,
    variables: TVariables,
  ) => Partial<SettingsPatch>,
) {
  const queryClient = useQueryClient();
  return useAppMutation({
    mutationFn: (variables: TVariables) => {
      const current =
        queryClient.getQueryData<AppConfig>(settingsKeys.settings) ??
        DEFAULT_SETTINGS;
      return api().settings.save({
        steam_path_override: current.steam_path_override ?? "",
        greenluma_dir: current.greenluma_dir ?? "",
        export_dir: current.export_dir ?? "",
        proxy_url: current.proxy_url ?? "",
        github_mirror: current.github_mirror ?? "",
        github_token: current.github_token ?? "",
        dark_theme: current.dark_theme,
        language: current.language,
        ...buildPatch(current, variables),
      });
    },
    onSuccess: (updated) =>
      queryClient.setQueryData(settingsKeys.settings, updated),
  });
}

export const useSetThemeMutation = () =>
  usePatchSettingsMutation((_current, dark_theme: boolean) => ({ dark_theme }));

export const useToggleThemeMutation = () =>
  usePatchSettingsMutation((current) => ({ dark_theme: !current.dark_theme }));

export const useSetLanguageMutation = () =>
  usePatchSettingsMutation((_current, language: AppConfig["language"]) => ({
    language,
  }));
