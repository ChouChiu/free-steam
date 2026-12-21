import { useInspectorStore } from "@features/inspector/renderer";
import { useI18n } from "@shared/renderer/i18n";
import { libraryKeys, settingsKeys } from "@shared/renderer/lib/queryKeys";
import { showErrorToast, showToast } from "@shared/renderer/lib/toast";
import type { LibraryItem } from "@shared/types/index.ts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

export { libraryKeys };

export function useLibraryQuery() {
  return useQuery({
    queryKey: libraryKeys.library,
    queryFn: () => window.api.library.scan(),
    staleTime: 60_000,
  });
}

export function useLibraryCount() {
  return useQuery({
    queryKey: libraryKeys.library,
    queryFn: () => window.api.library.scan(),
    staleTime: 60_000,
    select: (items) => items.length,
  });
}

export function useUpdateDlcsMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: ({ appId, dlcIds }: { appId: number; dlcIds: number[] }) =>
      window.api.library.updateDlcs(appId, dlcIds),
    onSuccess: (_data, vars) => {
      qc.setQueryData<LibraryItem[]>(libraryKeys.library, (prev) =>
        prev?.map((item) =>
          item.app_id === vars.appId
            ? { ...item, installed_dlc_ids: [...vars.dlcIds] }
            : item,
        ),
      );
      showToast("success", t.inspDlcUpdated);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useUninstallGameMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  const closeInspector = useInspectorStore((s) => s.closeInspector);
  return useMutation({
    mutationFn: (appId: number) => window.api.library.uninstall(appId),
    onSuccess: (_data, appId) => {
      qc.setQueryData<LibraryItem[]>(libraryKeys.library, (prev) =>
        prev?.filter((item) => item.app_id !== appId),
      );
      if (useInspectorStore.getState().selectedAppId === appId) {
        closeInspector();
      }
      showToast("success", t.inspRemoved);
      void qc.invalidateQueries({ queryKey: settingsKeys.healthReport });
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

const BATCH_UNINSTALL_CONCURRENCY = 8;

export function useBatchUninstallGamesMutation() {
  const qc = useQueryClient();
  const t = useI18n();
  const closeInspector = useInspectorStore((s) => s.closeInspector);
  return useMutation({
    mutationFn: async (appIds: number[]) => {
      const removedIds: number[] = [];
      const failed: unknown[] = [];
      let nextIdx = 0;
      const workerCount = Math.min(BATCH_UNINSTALL_CONCURRENCY, appIds.length);
      const workers = Array.from({ length: workerCount }, async () => {
        while (nextIdx < appIds.length) {
          const id = appIds[nextIdx++];
          try {
            await window.api.library.uninstall(id);
            removedIds.push(id);
          } catch (err) {
            failed.push(err);
          }
        }
      });
      await Promise.all(workers);
      return { removedIds, failed };
    },
    onSuccess: ({ removedIds, failed }) => {
      if (removedIds.length > 0) {
        const removedSet = new Set(removedIds);
        qc.setQueryData<LibraryItem[]>(libraryKeys.library, (prev) =>
          prev?.filter((item) => !removedSet.has(item.app_id)),
        );
        const sel = useInspectorStore.getState().selectedAppId;
        if (sel !== null && removedSet.has(sel)) closeInspector();
        showToast("success", `${t.inspRemoved} (${removedIds.length})`);
        void qc.invalidateQueries({ queryKey: settingsKeys.healthReport });
      }
      if (failed.length > 0) {
        showErrorToast(t.errPrefix, failed[0]);
      }
    },
  });
}
