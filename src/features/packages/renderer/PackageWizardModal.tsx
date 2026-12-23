import "@mantine/core/styles/Stepper.css";
import * as M from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { usePackagesStore } from ".";
import { ExportWizardBody } from "./ExportWizardBody";
import { ImportWizardBody } from "./ImportWizardBody";

export function PackageWizardModal() {
  const t = useI18n();
  const mode = usePackagesStore((state) => state.mode);
  const initialPath = usePackagesStore((state) => state.initialPath);
  const exportAppIds = usePackagesStore((state) => state.exportAppIds);
  const closeWizard = usePackagesStore((state) => state.closeWizard);

  return (
    <M.Modal
      opened={mode !== null}
      onClose={closeWizard}
      title={
        mode === "export" ? t.pkgWizardTitleExport : t.pkgWizardTitleImport
      }
      size="lg"
    >
      {mode === "import" ? (
        <ImportWizardBody
          key={initialPath ?? "manual"}
          initialPath={initialPath}
          onClose={closeWizard}
        />
      ) : mode === "export" ? (
        <ExportWizardBody appIds={exportAppIds} onClose={closeWizard} />
      ) : null}
    </M.Modal>
  );
}
