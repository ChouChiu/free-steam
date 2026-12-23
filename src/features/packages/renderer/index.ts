import { api, libraryKeys, useAppMutation } from "@shared/renderer/lib/query";
import { showToast } from "@shared/renderer/lib/utils";
import { useMutation } from "@tanstack/react-query";

export { useExportPackageMutation } from "@shared/renderer/queries";
export { usePackagesStore } from "@shared/renderer/state";
export { PackagesHost } from "./PackagesHost";

export const useInspectPackageMutation = () =>
  useMutation({
    mutationFn: (filePath: string) => api().packages.inspectLocal(filePath),
  });

export const useImportPackagePathMutation = () =>
  useAppMutation({
    mutationFn: (filePath: string) => api().packages.importLocal(filePath),
    invalidate: [libraryKeys.library],
    onSuccess: (report, _variables, { t }) =>
      showToast(
        "success",
        `${t.toastImported}: [${report.app_id}] ${report.message}`,
      ),
  });

export const useBatchExportPackagesMutation = () =>
  useAppMutation({
    mutationFn: (vars: { appIds: number[]; outputDir: string }) =>
      api().packages.batchExportGames(vars.appIds, vars.outputDir),
  });
