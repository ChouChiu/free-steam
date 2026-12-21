import { Paper, Stack, Text, ThemeIcon, Transition } from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
import { showToast } from "@shared/renderer/lib/toast";
import { IconFileImport } from "@tabler/icons-react";
import { useEffect, useRef, useState } from "react";
import classes from "./GlobalDropOverlay.module.css";
import { usePackagesStore } from "./store";

const SUPPORTED_EXTENSIONS = [".zip", ".lua", ".manifest"];

function isSupportedPackage(filePath: string): boolean {
  const lower = filePath.toLowerCase();
  return SUPPORTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

function hasFiles(event: DragEvent): boolean {
  return Boolean(event.dataTransfer?.types.includes("Files"));
}

export function GlobalDropOverlay() {
  const t = useI18n();
  const openImportWizard = usePackagesStore((s) => s.openImportWizard);
  const [dragging, setDragging] = useState(false);
  const dragDepthRef = useRef(0);

  useEffect(() => {
    const onDragEnter = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current += 1;
      setDragging(true);
    };

    const onDragOver = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) {
        event.dataTransfer.dropEffect = "copy";
      }
      setDragging(true);
    };

    const onDragLeave = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setDragging(false);
      }
    };

    const onDrop = (event: DragEvent) => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      dragDepthRef.current = 0;
      setDragging(false);

      const file = event.dataTransfer?.files?.[0];
      if (!file) return;
      const resolvedPath = window.api.system.getPathForFile(file);
      if (!resolvedPath) return;

      if (isSupportedPackage(resolvedPath)) {
        openImportWizard(resolvedPath);
      } else {
        showToast("warning", t.pkgDropUnsupported);
      }
    };

    window.addEventListener("dragenter", onDragEnter);
    window.addEventListener("dragover", onDragOver);
    window.addEventListener("dragleave", onDragLeave);
    window.addEventListener("drop", onDrop);

    return () => {
      window.removeEventListener("dragenter", onDragEnter);
      window.removeEventListener("dragover", onDragOver);
      window.removeEventListener("dragleave", onDragLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, [openImportWizard, t.pkgDropUnsupported]);

  return (
    <Transition
      mounted={dragging}
      transition="fade"
      duration={140}
      timingFunction="cubic-bezier(0.22, 1, 0.36, 1)"
    >
      {(styles) => (
        <div className={classes.overlay} style={styles} aria-live="polite">
          <Paper className={classes.card}>
            <Stack align="center" gap="sm">
              <ThemeIcon size={56} radius="xl" variant="default" color="brand">
                <IconFileImport
                  size={28}
                  color={iconColor("brand")}
                  aria-hidden="true"
                />
              </ThemeIcon>
              <Text
                fw={600}
                size="md"
                ta="center"
                c="var(--mantine-color-bright)"
              >
                {t.pkgDropTitle}
              </Text>
              <Text size="sm" ta="center">
                {t.pkgDropSubtitle}
              </Text>
            </Stack>
          </Paper>
        </div>
      )}
    </Transition>
  );
}
