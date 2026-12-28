import {
  api,
  backendsKeys,
  libraryKeys,
  settingsKeys,
  useAppMutation,
} from "@shared/renderer/lib/query";
import { showToast } from "@shared/renderer/lib/utils";
import { usePatchSettingsMutation } from "@shared/renderer/queries";
import type { AppConfig, SettingsPatch } from "@shared/types/index.ts";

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

export const useSetThemeMutation = () =>
  usePatchSettingsMutation((_current, dark_theme: boolean) => ({ dark_theme }));

export const useSetLanguageMutation = () =>
  usePatchSettingsMutation((_current, language: AppConfig["language"]) => ({
    language,
  }));
