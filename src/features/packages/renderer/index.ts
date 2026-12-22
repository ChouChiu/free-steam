import { api, libraryKeys, useAppMutation } from "@shared/renderer/lib/query";
import { showToast } from "@shared/renderer/lib/utils";
import { useMutation } from "@tanstack/react-query";
import { create } from "zustand";

export { PackagesHost } from "./PackagesHost";

export const usePackagesStore = create<{
  mode: "import" | "export" | null;
  initialPath: string | null;
  exportAppIds: number[];
  openImportWizard: (initialPath?: string | null) => void;
  openExportWizard: (appIds?: number[]) => void;
  closeWizard: () => void;
}>((set) => ({
  mode: null,
  initialPath: null,
  exportAppIds: [],
  openImportWizard: (initialPath = null) =>
    set({ mode: "import", initialPath, exportAppIds: [] }),
  openExportWizard: (exportAppIds = []) =>
    set({ mode: "export", initialPath: null, exportAppIds }),
  closeWizard: () => set({ mode: null, initialPath: null }),
}));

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
