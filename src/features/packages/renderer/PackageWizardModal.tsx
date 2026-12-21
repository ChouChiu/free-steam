import { Modal } from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { useEffect, useState } from "react";
import { ExportWizardBody } from "./ExportWizardBody";
import { ImportWizardBody } from "./ImportWizardBody";
import { usePackagesStore } from "./store";

export function PackageWizardModal() {
  const t = useI18n();
  const mode = usePackagesStore((s) => s.mode);
  const initialPath = usePackagesStore((s) => s.initialPath);
  const exportAppIds = usePackagesStore((s) => s.exportAppIds);
  const closeWizard = usePackagesStore((s) => s.closeWizard);

  const opened = mode !== null;
  const [snapshot, setSnapshot] = useState({
    mode,
    initialPath,
    exportAppIds,
  });
  useEffect(() => {
    if (opened) {
      setSnapshot({ mode, initialPath, exportAppIds });
    }
  }, [opened, mode, initialPath, exportAppIds]);
  const shown = opened ? { mode, initialPath, exportAppIds } : snapshot;

  const title =
    shown.mode === "export" ? t.pkgWizardTitleExport : t.pkgWizardTitleImport;

  return (
    <Modal opened={opened} onClose={closeWizard} title={title} size="lg">
      {shown.mode === "import" ? (
        <ImportWizardBody
          key={shown.initialPath ?? "manual"}
          initialPath={shown.initialPath}
          onClose={closeWizard}
        />
      ) : shown.mode === "export" ? (
        <ExportWizardBody appIds={shown.exportAppIds} onClose={closeWizard} />
      ) : null}
    </Modal>
  );
}
