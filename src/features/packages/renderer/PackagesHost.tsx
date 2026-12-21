import { lazy, Suspense } from "react";
import { GlobalDropOverlay } from "./GlobalDropOverlay";
import { usePackagesStore } from "./store";

const PackageWizardModal = lazy(() =>
  import("./PackageWizardModal").then((mod) => ({
    default: mod.PackageWizardModal,
  })),
);

/**
 * Single public host for packages feature: eager drop overlay + lazy-mounted wizard modal.
 */
export function PackagesHost() {
  const mode = usePackagesStore((s) => s.mode);
  return (
    <>
      <GlobalDropOverlay />
      {mode !== null ? (
        <Suspense fallback={null}>
          <PackageWizardModal />
        </Suspense>
      ) : null}
    </>
  );
}
