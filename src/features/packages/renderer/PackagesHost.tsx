import * as M from "@mantine/core";
import { BRIGHT_TEXT, CategoryIcon } from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { showToast } from "@shared/renderer/lib/utils";
import { usePackagesStore } from "@shared/renderer/state";
import { IconFileImport } from "@tabler/icons-react";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import classes from "./PackagesHost.module.css";

const PackageWizardModal = lazy(() =>
  import("./PackageWizardModal").then((mod) => ({
    default: mod.PackageWizardModal,
  })),
);

const hasDraggedFiles = (event: DragEvent) =>
  Boolean(event.dataTransfer?.types.includes("Files"));

export function PackagesHost() {
  const t = useI18n();
  const hasWizard = usePackagesStore((state) => state.wizard !== null);
  const openImportWizard = usePackagesStore((state) => state.openImportWizard);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    const listeners: [string, (event: DragEvent) => void][] = [
      [
        "dragenter",
        (event) => {
          if (!hasDraggedFiles(event)) return;
          event.preventDefault();
          dragDepthRef.current++;
          setIsDragging(true);
        },
      ],
      [
        "dragover",
        (event) => {
          if (!hasDraggedFiles(event)) return;
          event.preventDefault();
          if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
          setIsDragging(true);
        },
      ],
      [
        "dragleave",
        (event) => {
          if (!hasDraggedFiles(event)) return;
          dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
          if (!dragDepthRef.current) setIsDragging(false);
        },
      ],
      [
        "drop",
        (event) => {
          if (!hasDraggedFiles(event)) return;
          event.preventDefault();
          dragDepthRef.current = 0;
          setIsDragging(false);
          const file = event.dataTransfer?.files?.[0];
          const filePath = file ? window.api.system.getPathForFile(file) : "";
          if (!filePath) return;
          if (/\.(?:zip|lua|manifest)$/i.test(filePath)) {
            openImportWizard(filePath);
          } else {
            showToast("warning", t.pkgDropUnsupported);
          }
        },
      ],
    ];

    for (const [eventName, handler] of listeners) {
      window.addEventListener(eventName, handler as EventListener);
    }
    return () => {
      for (const [eventName, handler] of listeners) {
        window.removeEventListener(eventName, handler as EventListener);
      }
    };
  }, [openImportWizard, t.pkgDropUnsupported]);

  return (
    <>
      <M.Transition
        mounted={isDragging}
        transition="fade"
        duration={140}
        timingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
      >
        {(styles) => (
          <div
            className={classes.dropOverlay}
            style={styles}
            aria-live="polite"
          >
            <M.Paper
              p="xl"
              maw={440}
              w="100%"
              shadow="lg"
              radius="lg"
              className={classes.dropCard}
            >
              <M.Stack align="center" gap="sm">
                <CategoryIcon
                  icon={IconFileImport}
                  color="brand"
                  size={56}
                  iconSize={28}
                  radius="xl"
                />
                <M.Text fw={600} size="md" ta="center" c={BRIGHT_TEXT}>
                  {t.pkgDropTitle}
                </M.Text>
                <M.Text size="sm" ta="center">
                  {t.pkgDropSubtitle}
                </M.Text>
              </M.Stack>
            </M.Paper>
          </div>
        )}
      </M.Transition>

      {hasWizard && (
        <Suspense fallback={null}>
          <PackageWizardModal />
        </Suspense>
      )}
    </>
  );
}
