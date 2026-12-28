import {
  api,
  backendsKeys,
  libraryKeys,
  settingsKeys,
  sourcesKeys,
  useAppMutation,
  useAppQuery,
} from "@shared/renderer/lib/query";
import { showToast } from "@shared/renderer/lib/utils";
import type {
  AppConfig,
  BackendId,
  SettingsPatch,
} from "@shared/types/index.ts";
import { useQueryClient } from "@tanstack/react-query";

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

export const useSourcesQuery = () =>
  useAppQuery(sourcesKeys.sources, () => api().sources.list());

export const useSourceHealthQuery = () =>
  useAppQuery(sourcesKeys.health, () => api().sources.getHealth(), 15_000);

export const useBackendsQuery = (options?: { enabled?: boolean }) =>
  useAppQuery(
    backendsKeys.backends,
    () => api().backends.list(),
    30_000,
    options,
  );

export const useSteamEnvQuery = () =>
  useAppQuery(backendsKeys.steamEnv, () =>
    api().backends.getSteamEnvironment(),
  );

export const useActivateBackendMutation = () =>
  useAppMutation({
    mutationFn: (backendId: BackendId) => api().backends.activate(backendId),
    invalidate: [
      settingsKeys.settings,
      settingsKeys.healthReport,
      libraryKeys.library,
    ],
    onSuccess: (_data, _variables, { t }) =>
      showToast("success", t.backendsSwitched),
  });

export const useRestartSteamMutation = () =>
  useAppMutation({
    mutationFn: () => api().backends.restartSteam(),
    onSuccess: (message, _variables, { queryClient }) => {
      showToast("success", message);
      for (const delayMs of [1500, 4500]) {
        setTimeout(
          () =>
            void queryClient.invalidateQueries({
              queryKey: settingsKeys.healthReport,
            }),
          delayMs,
        );
      }
    },
  });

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

export function usePatchSettingsMutation<TVariables = void>(
  buildPatch: (
    current: AppConfig,
    variables: TVariables,
  ) => Partial<SettingsPatch>,
) {
  const queryClient = useQueryClient();
  return useAppMutation({
    mutationFn: async (variables: TVariables) => {
      const current =
        queryClient.getQueryData<AppConfig>(settingsKeys.settings) ??
        (await api().settings.get());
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

export const useToggleThemeMutation = () =>
  usePatchSettingsMutation((current) => ({ dark_theme: !current.dark_theme }));

export const useExportPackageMutation = () =>
  useAppMutation({
    mutationFn: async (appId: number) => {
      const outputPath = await api().system.saveDialog({
        defaultPath: `${appId}.zip`,
        filters: [{ name: "ZIP", extensions: ["zip"] }],
      });
      return outputPath ? api().packages.exportGame(appId, outputPath) : null;
    },
    onSuccess: (filesWritten, _variables, { t }) =>
      filesWritten !== null &&
      showToast("success", `${t.toastExported} (${filesWritten})`),
  });
