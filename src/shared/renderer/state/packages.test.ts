import { afterEach, describe, expect, it } from "bun:test";
import { usePackagesStore } from "./index";

afterEach(() => usePackagesStore.setState(usePackagesStore.getInitialState()));

describe("package wizard presentation", () => {
  it("retains the active export payload until the closing transition completes", () => {
    const { closeWizard, finishWizardExit, openExportWizard } =
      usePackagesStore.getState();
    openExportWizard([42]);
    const opened = usePackagesStore.getState().wizard;
    expect(opened?.mode).toBe("export");
    if (!opened) throw new Error("Expected an open package wizard");
    closeWizard(opened.id);
    expect(usePackagesStore.getState().wizardOpened).toBe(false);
    expect(usePackagesStore.getState().wizard?.exportAppIds).toEqual([42]);
    finishWizardExit(opened.id);
    expect(usePackagesStore.getState().wizard).toBeNull();
  });

  it("ignores a delayed close or exit from a replaced wizard", () => {
    const {
      closeWizard,
      finishWizardExit,
      openExportWizard,
      openImportWizard,
    } = usePackagesStore.getState();
    openExportWizard([42]);
    const oldWizard = usePackagesStore.getState().wizard;
    if (!oldWizard) throw new Error("Expected an open package wizard");
    closeWizard(oldWizard.id);
    openImportWizard("fixture.zip");
    finishWizardExit(oldWizard.id);
    closeWizard(oldWizard.id);
    expect(usePackagesStore.getState().wizard?.initialPath).toBe("fixture.zip");
    expect(usePackagesStore.getState().wizardOpened).toBe(true);
  });
});
