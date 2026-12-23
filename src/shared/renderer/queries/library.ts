import {
  api,
  libraryKeys,
  settingsKeys,
  useAppMutation,
  useAppQuery,
} from "@shared/renderer/lib/query";
import { showErrorToast, showToast } from "@shared/renderer/lib/utils";
import { useInspectorStore } from "@shared/renderer/state";
import type { LibraryItem } from "@shared/types/index.ts";

export const useLibraryQuery = () =>
  useAppQuery(libraryKeys.library, () => api().library.scan());

export const useLibraryCount = () =>
  useAppQuery(libraryKeys.library, () => api().library.scan(), 60_000, {
    select: (items) => items.length,
  });

export const useUpdateDlcsMutation = () =>
  useAppMutation({
    mutationFn: (vars: { appId: number; dlcIds: number[] }) =>
      api().library.updateDlcs(vars.appId, vars.dlcIds),
    onSuccess: (_data, vars, { queryClient, t }) => {
      queryClient.setQueryData<LibraryItem[]>(libraryKeys.library, (prev) =>
        prev?.map((item) =>
          item.app_id === vars.appId
            ? { ...item, installed_dlc_ids: [...vars.dlcIds] }
            : item,
        ),
      );
      showToast("success", t.inspDlcUpdated);
    },
  });

export const useCompleteDlcsMutation = () =>
  useAppMutation({
    mutationFn: (vars: { appId: number; dlcIds?: number[] }) =>
      api().library.completeDlcs(vars),
    invalidate: [libraryKeys.library, settingsKeys.healthReport],
    onSuccess: (data, _vars, { t }) => {
      showToast(
        "success",
        `${t.inspDlcCompleted} (${data.dlc_count} DLC · +${data.added_depots} Depots · ${data.manifests_written} Manifests)`,
      );
    },
  });

export function useUninstallGameMutation() {
  const closeInspector = useInspectorStore((state) => state.closeInspector);
  return useAppMutation({
    mutationFn: (appId: number) => api().library.uninstall(appId),
    invalidate: [settingsKeys.healthReport],
    onSuccess: (_data, appId, { queryClient, t }) => {
      queryClient.setQueryData<LibraryItem[]>(libraryKeys.library, (prev) =>
        prev?.filter((item) => item.app_id !== appId),
      );
      if (useInspectorStore.getState().selectedAppId === appId) {
        closeInspector();
      }
      showToast("success", t.inspRemoved);
    },
  });
}

export function useBatchUninstallGamesMutation() {
  const closeInspector = useInspectorStore((state) => state.closeInspector);
  return useAppMutation({
    mutationFn: async (appIds: number[]) => {
      const removedIds: number[] = [];
      const errors: unknown[] = [];
      let cursor = 0;

      await Promise.all(
        Array.from({ length: Math.min(8, appIds.length) }, async () => {
          while (cursor < appIds.length) {
            const appId = appIds[cursor++];
            try {
              await api().library.uninstall(appId);
              removedIds.push(appId);
            } catch (error) {
              errors.push(error);
            }
          }
        }),
      );
      return { removedIds, errors };
    },
    onSuccess: ({ removedIds, errors }, _variables, { queryClient, t }) => {
      if (removedIds.length) {
        const removedSet = new Set(removedIds);
        queryClient.setQueryData<LibraryItem[]>(libraryKeys.library, (prev) =>
          prev?.filter((item) => !removedSet.has(item.app_id)),
        );
        const selectedAppId = useInspectorStore.getState().selectedAppId;
        if (selectedAppId !== null && removedSet.has(selectedAppId)) {
          closeInspector();
        }
        showToast("success", `${t.inspRemoved} (${removedIds.length})`);
        void queryClient.invalidateQueries({
          queryKey: settingsKeys.healthReport,
        });
      }
      if (errors.length) showErrorToast(t.errPrefix, errors[0]);
    },
  });
}
