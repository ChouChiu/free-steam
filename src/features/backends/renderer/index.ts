import {
  api,
  backendsKeys,
  libraryKeys,
  settingsKeys,
  useAppMutation,
  useAppQuery,
  useRefreshAll,
} from "@shared/renderer/lib/query";
import { showErrorToast, showToast } from "@shared/renderer/lib/utils";
import type { BackendId, BackendUpdateInfo } from "@shared/types/index.ts";
import { create } from "zustand";

export { backendsKeys };

export const useBackendsStore = create<{
  updates: Partial<Record<BackendId, BackendUpdateInfo>>;
  checkingAll: boolean;
  setUpdate: (backendId: BackendId, info: BackendUpdateInfo) => void;
  setUpdates: (infos: BackendUpdateInfo[]) => void;
  setCheckingAll: (checking: boolean) => void;
}>((set) => ({
  updates: {},
  checkingAll: false,
  setUpdate: (backendId, info) =>
    set((state) => ({ updates: { ...state.updates, [backendId]: info } })),
  setUpdates: (infos) =>
    set((state) => ({
      updates: {
        ...state.updates,
        ...Object.fromEntries(infos.map((info) => [info.backend_id, info])),
      },
    })),
  setCheckingAll: (checkingAll) => set({ checkingAll }),
}));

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

export function useRedetectSteamMutation() {
  const refreshAll = useRefreshAll();
  return useAppMutation({
    mutationFn: () => api().backends.redetectSteam(),
    onSuccess: async (_data, _variables, { t }) => {
      await refreshAll();
      showToast("success", t.backendsRedetected);
    },
  });
}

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

export function useCheckBackendUpdateMutation() {
  const setUpdate = useBackendsStore((state) => state.setUpdate);
  return useAppMutation({
    mutationFn: (backendId: BackendId) =>
      api().backends.checkUpdate(backendId, true),
    onSuccess: (info, _variables, { t }) => {
      setUpdate(info.backend_id, info);
      if (info.error) showErrorToast(t.errPrefix, info.error);
      else if (info.has_update) {
        showToast(
          "info",
          `${t.backendsUpdateAvailable}: ${info.latest_version ?? ""}`,
        );
      } else {
        showToast("success", t.backendsUpToDate);
      }
    },
  });
}

export function useCheckAllBackendUpdatesMutation() {
  const { setUpdates, setCheckingAll } = useBackendsStore();
  return useAppMutation({
    mutationFn: async () => {
      setCheckingAll(true);
      try {
        return await api().backends.checkAllUpdates();
      } finally {
        setCheckingAll(false);
      }
    },
    onSuccess: (infos, _variables, { t }) => {
      setUpdates(infos);
      const updateCount = infos.filter((info) => info.has_update).length;
      showToast(
        updateCount ? "info" : "success",
        updateCount
          ? `${t.backendsUpdateAvailable}: ${updateCount}`
          : t.backendsUpToDate,
      );
    },
  });
}

export function useInstallOrUpdateBackendMutation() {
  const setUpdate = useBackendsStore((state) => state.setUpdate);
  return useAppMutation({
    mutationFn: (backendId: BackendId) =>
      api().backends.installOrUpdate(backendId),
    invalidate: [
      backendsKeys.backends,
      backendsKeys.steamEnv,
      settingsKeys.healthReport,
    ],
    onSuccess: async (result) => {
      showToast("success", result.message);
      const refreshed = await api()
        .backends.checkUpdate(result.backend_id, true)
        .catch(() => null);
      if (refreshed) setUpdate(result.backend_id, refreshed);
    },
  });
}
