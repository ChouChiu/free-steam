import { create } from "zustand";

export type PackageWizardMode = "import" | "export";

interface PackagesState {
  mode: PackageWizardMode | null;
  initialPath: string | null;
  exportAppIds: number[];
  dragOver: boolean;
  openImportWizard: (filePath?: string | null) => void;
  openExportWizard: (appIds?: number[]) => void;
  closeWizard: () => void;
  setDragOver: (dragOver: boolean) => void;
}

export const usePackagesStore = create<PackagesState>((set) => ({
  mode: null,
  initialPath: null,
  exportAppIds: [],
  dragOver: false,
  openImportWizard: (filePath = null) =>
    set({
      mode: "import",
      initialPath: filePath,
      exportAppIds: [],
      dragOver: false,
    }),
  openExportWizard: (appIds = []) =>
    set({
      mode: "export",
      initialPath: null,
      exportAppIds: appIds,
      dragOver: false,
    }),
  closeWizard: () => set({ mode: null, initialPath: null, dragOver: false }),
  setDragOver: (dragOver) => set({ dragOver }),
}));
