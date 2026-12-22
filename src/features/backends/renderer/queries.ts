import { useRefreshAll } from "@shared/renderer/hooks/useRefreshAll";
import { useI18n } from "@shared/renderer/i18n";
import {
  backendsKeys,
  libraryKeys,
  settingsKeys,
} from "@shared/renderer/lib/queryKeys";
import { showErrorToast, showToast } from "@shared/renderer/lib/toast";
import type { BackendId } from "@shared/types/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useBackendsStore } from "./store";

export { backendsKeys };

export function useBackendsQuery(options?: { enabled?: boolean }) {
  return useQuery({
    queryKey: backendsKeys.backends,
    queryFn: () => window.api.backends.list(),
    staleTime: 30_000,
    enabled: options?.enabled ?? true,
  });
}

export function useSteamEnvQuery() {
  return useQuery({
    queryKey: backendsKeys.steamEnv,
    queryFn: () => window.api.backends.getSteamEnvironment(),
    staleTime: 60_000,
  });
}

export function useActivateBackendMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: (backendId: BackendId) =>
      window.api.backends.activate(backendId),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: settingsKeys.settings });
      void qc.invalidateQueries({ queryKey: settingsKeys.healthReport });
      void qc.invalidateQueries({ queryKey: libraryKeys.library });
      showToast("success", t.backendsSwitched);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useRedetectSteamMutation() {
  const refreshAll = useRefreshAll();
  const t = useI18n();
  return useMutation({
    mutationFn: () => window.api.backends.redetectSteam(),
    onSuccess: async () => {
      await refreshAll();
      showToast("success", t.backendsRedetected);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useRestartSteamMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: () => window.api.backends.restartSteam(),
    onSuccess: (msg) => {
      showToast("success", msg);
      setTimeout(() => {
        void qc.invalidateQueries({ queryKey: settingsKeys.healthReport });
      }, 1500);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useCheckBackendUpdateMutation() {
  const t = useI18n();
  const setUpdate = useBackendsStore((s) => s.setUpdate);
  return useMutation({
    mutationFn: (backendId: BackendId) =>
      window.api.backends.checkUpdate(backendId, true),
    onSuccess: (info) => {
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
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useCheckAllBackendUpdatesMutation() {
  const t = useI18n();
  const setUpdates = useBackendsStore((s) => s.setUpdates);
  const setCheckingAll = useBackendsStore((s) => s.setCheckingAll);
  return useMutation({
    mutationFn: async () => {
      setCheckingAll(true);
      try {
        return await window.api.backends.checkAllUpdates();
      } finally {
        setCheckingAll(false);
      }
    },
    onSuccess: (infos) => {
      setUpdates(infos);
      const count = infos.filter((i) => i.has_update).length;
      showToast(
        count > 0 ? "info" : "success",
        count > 0
          ? `${t.backendsUpdateAvailable}: ${count}`
          : t.backendsUpToDate,
      );
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useInstallOrUpdateBackendMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  const setUpdate = useBackendsStore((s) => s.setUpdate);
  return useMutation({
    mutationFn: (backendId: BackendId) =>
      window.api.backends.installOrUpdate(backendId),
    onSuccess: async (result) => {
      showToast("success", result.message);
      await Promise.all([
        qc.invalidateQueries({ queryKey: backendsKeys.backends }),
        qc.invalidateQueries({ queryKey: backendsKeys.steamEnv }),
        qc.invalidateQueries({ queryKey: settingsKeys.healthReport }),
      ]);
      const refreshed = await window.api.backends
        .checkUpdate(result.backend_id, true)
        .catch(() => null);
      if (refreshed) setUpdate(result.backend_id, refreshed);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}
