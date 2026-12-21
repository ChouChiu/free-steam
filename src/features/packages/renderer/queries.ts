import { useI18n } from "@shared/renderer/i18n";
import { libraryKeys } from "@shared/renderer/lib/queryKeys";
import { showErrorToast, showToast } from "@shared/renderer/lib/toast";
import { useMutation, useQueryClient } from "@tanstack/react-query";

export function useExportPackageMutation() {
  const t = useI18n();
  return useMutation({
    mutationFn: async (appId: number) => {
      const target = await window.api.system.saveDialog({
        defaultPath: `${appId}.zip`,
        filters: [{ name: "ZIP", extensions: ["zip"] }],
      });
      if (!target) return null;
      return window.api.packages.exportGame(appId, target);
    },
    onSuccess: (count) => {
      if (count === null) return;
      showToast("success", `${t.toastExported} (${count})`);
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useInspectPackageMutation() {
  return useMutation({
    mutationFn: (filePath: string) =>
      window.api.packages.inspectLocal(filePath),
  });
}

export function useImportPackagePathMutation() {
  const queryClient = useQueryClient();
  const t = useI18n();
  return useMutation({
    mutationFn: (filePath: string) => window.api.packages.importLocal(filePath),
    onSuccess: (report) => {
      showToast(
        "success",
        `${t.toastImported}: [${report.app_id}] ${report.message}`,
      );
      void queryClient.invalidateQueries({ queryKey: libraryKeys.library });
    },
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}

export function useBatchExportPackagesMutation() {
  const t = useI18n();
  return useMutation({
    mutationFn: ({
      appIds,
      outputDir,
    }: {
      appIds: number[];
      outputDir: string;
    }) => window.api.packages.batchExportGames(appIds, outputDir),
    onError: (err) => showErrorToast(t.errPrefix, err),
  });
}
