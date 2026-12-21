import { useI18n } from "@shared/renderer/i18n";
import {
  backendsKeys,
  libraryKeys,
  settingsKeys,
} from "@shared/renderer/lib/queryKeys";
import { showErrorToast, showToast } from "@shared/renderer/lib/toast";
import type { AppConfig, SettingsPatch } from "@shared/types/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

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

export function useSettingsQuery() {
  return useQuery({
    queryKey: settingsKeys.settings,
    queryFn: () => window.api.settings.get(),
    staleTime: 60_000,
  });
}

export function useShellPreferencesQuery() {
  return useQuery({
    queryKey: settingsKeys.settings,
    queryFn: () => window.api.settings.get(),
    staleTime: 60_000,
    select: (cfg) => ({
      dark_theme: cfg.dark_theme,
      language: cfg.language,
    }),
  });
}

export function useHealthReportQuery() {
  return useQuery({
    queryKey: settingsKeys.healthReport,
    queryFn: () => window.api.settings.getHealthReport(),
    staleTime: 30_000,
  });
}

function toPatch(
  cfg: AppConfig,
  overrides: Partial<SettingsPatch>,
): SettingsPatch {
  return {
    steam_path_override: cfg.steam_path_override ?? "",
    greenluma_dir: cfg.greenluma_dir ?? "",
    export_dir: cfg.export_dir ?? "",
    proxy_url: cfg.proxy_url ?? "",
    github_mirror: cfg.github_mirror ?? "",
    github_token: cfg.github_token ?? "",
    dark_theme: cfg.dark_theme,
    language: cfg.language,
    ...overrides,
  };
}

export function useSaveSettingsMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: (patch: SettingsPatch) => window.api.settings.save(patch),
    onSuccess: (updated) => {
      qc.setQueryData(settingsKeys.settings, updated);
      void qc.invalidateQueries({ queryKey: settingsKeys.healthReport });
      void qc.invalidateQueries({ queryKey: backendsKeys.steamEnv });
      void qc.invalidateQueries({ queryKey: backendsKeys.backends });
      void qc.invalidateQueries({ queryKey: libraryKeys.library });
      showToast("success", t.settingsSaved);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useSetThemeMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: (darkTheme: boolean) => {
      const current =
        qc.getQueryData<AppConfig>(settingsKeys.settings) ?? DEFAULT_SETTINGS;
      return window.api.settings.save(
        toPatch(current, { dark_theme: darkTheme }),
      );
    },
    onSuccess: (updated) => qc.setQueryData(settingsKeys.settings, updated),
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useToggleThemeMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: () => {
      const current =
        qc.getQueryData<AppConfig>(settingsKeys.settings) ?? DEFAULT_SETTINGS;
      return window.api.settings.save(
        toPatch(current, { dark_theme: !current.dark_theme }),
      );
    },
    onSuccess: (updated) => qc.setQueryData(settingsKeys.settings, updated),
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useSetLanguageMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: (language: AppConfig["language"]) => {
      const current =
        qc.getQueryData<AppConfig>(settingsKeys.settings) ?? DEFAULT_SETTINGS;
      return window.api.settings.save(toPatch(current, { language }));
    },
    onSuccess: (updated) => qc.setQueryData(settingsKeys.settings, updated),
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}
