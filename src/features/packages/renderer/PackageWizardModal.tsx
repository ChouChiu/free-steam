import "@mantine/core/styles/Stepper.css";
import * as M from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { usePackagesStore } from "@shared/renderer/state";
import { ExportWizardBody } from "./ExportWizardBody";
import { ImportWizardBody } from "./ImportWizardBody";

export function PackageWizardModal() {
  const t = useI18n();
  const wizard = usePackagesStore((state) => state.wizard);
  const opened = usePackagesStore((state) => state.wizardOpened);
  const closeWizard = usePackagesStore((state) => state.closeWizard);
  const finishWizardExit = usePackagesStore((state) => state.finishWizardExit);

  if (!wizard) return null;
  const { id, mode, initialPath, exportAppIds } = wizard;
  const close = () => closeWizard(id);

  return (
    <M.Modal
      opened={opened}
      onClose={close}
      onExitTransitionEnd={() => finishWizardExit(id)}
      closeButtonProps={{ "aria-label": t.pkgClose }}
      title={
        mode === "export" ? t.pkgWizardTitleExport : t.pkgWizardTitleImport
      }
      size="lg"
    >
      {mode === "import" ? (
        <ImportWizardBody key={id} initialPath={initialPath} onClose={close} />
      ) : (
        <ExportWizardBody key={id} appIds={exportAppIds} onClose={close} />
      )}
    </M.Modal>
  );
}
