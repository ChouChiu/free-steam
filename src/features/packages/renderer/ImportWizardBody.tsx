import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CategoryIcon,
  CoverImage,
  Row,
  SECONDARY_TEXT,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { useHealthReportQuery } from "@shared/renderer/queries";
import { useShellStore } from "@shared/renderer/state";
import { steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import type { InstallReport, PackagePreview } from "@shared/types/index.ts";
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconFileImport,
  IconUpload,
} from "@tabler/icons-react";
import { type DragEvent, useCallback, useEffect, useState } from "react";
import classes from "./PackagesHost.module.css";
import {
  useImportPackagePathMutation,
  useInspectPackageMutation,
} from "./queries";

export function ImportWizardBody({
  initialPath,
  onClose,
}: {
  initialPath: string | null;
  onClose: () => void;
}) {
  const t = useI18n();
  const { data: health = null } = useHealthReportQuery();
  const setActivePage = useShellStore((state) => state.setActivePage);
  const inspectPackage = useInspectPackageMutation();
  const importPackage = useImportPackagePathMutation();

  const [step, setStep] = useState(0);
  const [filePath, setFilePath] = useState<string | null>(null);
  const [preview, setPreview] = useState<PackagePreview | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [installReport, setInstallReport] = useState<InstallReport | null>(
    null,
  );
  const [isDragHover, setIsDragHover] = useState(false);

  const { mutateAsync: inspectAsync } = inspectPackage;
  const runInspection = useCallback(
    async (selectedPath: string) => {
      setFilePath(selectedPath);
      setInspectError(null);
      setPreview(null);
      setStep(1);
      try {
        setPreview(await inspectAsync(selectedPath));
      } catch (error) {
        setInspectError(String(error));
      }
    },
    [inspectAsync],
  );

  useEffect(() => {
    if (initialPath) void runInspection(initialPath);
  }, [initialPath, runInspection]);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragHover(false);
    const file = event.dataTransfer.files?.[0];
    const droppedPath = file
      ? window.api?.system?.getPathForFile?.(file)
      : null;
    if (droppedPath) void runInspection(droppedPath);
  };

  return (
    <M.Stack gap="md">
      <M.Stepper size="sm" active={step} allowNextStepsSelect={false}>
        <M.Stepper.Step label={t.pkgStepSelect} />
        <M.Stepper.Step label={t.pkgStepPreview} />
        <M.Stepper.Step label={t.pkgStepDone} />
      </M.Stepper>

      {step === 0 ? (
        <M.Paper
          p="xl"
          withBorder
          onDragOver={(event) => {
            event.preventDefault();
            event.stopPropagation();
            if (!isDragHover) setIsDragHover(true);
          }}
          onDragLeave={(event) => {
            event.preventDefault();
            event.stopPropagation();
            setIsDragHover(false);
          }}
          onDrop={handleDrop}
          className={`${classes.dropZone} ${isDragHover ? classes.dropZoneActive : ""}`}
        >
          <M.Stack align="center" gap="sm">
            <CategoryIcon
              icon={IconUpload}
              size={44}
              iconSize={20}
              radius="md"
            />
            <M.Text fw={600} size="sm" ta="center" c={BRIGHT_TEXT}>
              {t.pkgDropTitle}
            </M.Text>
            <M.Text size="xs" c={SECONDARY_TEXT} ta="center">
              {t.pkgDropSubtitle}
            </M.Text>
            <ActionButton
              mt="xs"
              icon={IconFileImport}
              iconSize={16}
              onClick={() =>
                void window.api.system
                  .openDialog({
                    filters: [
                      { name: "Manifest Package", extensions: ["zip", "lua"] },
                    ],
                  })
                  .then((picked) => picked && void runInspection(picked))
              }
            >
              {t.pkgPickFile}
            </ActionButton>
          </M.Stack>
        </M.Paper>
      ) : step === 1 ? (
        inspectPackage.isPending ? (
          <M.Stack align="center" py="xl" gap="xs">
            <M.Loader size="sm" color="blue" />
            <M.Text size="sm">{t.pkgPreviewLoading}</M.Text>
          </M.Stack>
        ) : inspectError ? (
          <M.Stack gap="md">
            <M.Alert
              color="red"
              variant="outline"
              icon={<AppIcon icon={IconAlertCircle} size={18} />}
              title={t.errPrefix}
            >
              <M.Text size="xs" className="selectable">
                {inspectError}
              </M.Text>
            </M.Alert>
            <M.Group justify="flex-end">
              <ActionButton
                secondary
                icon={IconArrowLeft}
                iconSize={14}
                onClick={() => setStep(0)}
              >
                {t.pkgRechooseFile}
              </ActionButton>
            </M.Group>
          </M.Stack>
        ) : preview ? (
          <M.Stack gap="md">
            <M.Paper withBorder p="sm">
              <Row gap="md" align="flex-start">
                <M.Box w={140} className={classes.noShrink}>
                  <CoverImage
                    src={steamHeaderUrl(preview.app_id)}
                    alt={`App ${preview.app_id}`}
                    radius={6}
                  />
                </M.Box>
                <M.Stack gap={6} miw={0} flex={1}>
                  <Row>
                    <M.Text fw={600} size="sm" c={BRIGHT_TEXT} lineClamp={1}>
                      {preview.source_path.split(/[/\\]/).pop() ??
                        preview.source_path}
                    </M.Text>
                    <StatusBadge color="blue">.{preview.file_kind}</StatusBadge>
                  </Row>
                  <M.Text size="xs" ff="monospace" c={SECONDARY_TEXT}>
                    {t.pkgPreviewAppId}: {preview.app_id}
                  </M.Text>
                  <M.Text size="xs" c={SECONDARY_TEXT}>
                    {t.pkgPreviewBackend}:{" "}
                    <M.Text component="span" fw={500} c={BRIGHT_TEXT}>
                      {health?.active_backend_name ?? "-"}
                    </M.Text>
                  </M.Text>
                </M.Stack>
              </Row>
            </M.Paper>

            <M.SimpleGrid cols={2} spacing="xs">
              {[
                { label: t.pkgPreviewDepots, value: preview.depot_count },
                { label: t.pkgPreviewManifests, value: preview.manifest_count },
                { label: t.pkgPreviewDlcs, value: preview.dlc_ids.length },
              ].map((metric) => (
                <M.Box key={metric.label} className={classes.statBox}>
                  <M.Text size="xs" c={SECONDARY_TEXT}>
                    {metric.label}
                  </M.Text>
                  <M.Text fw={700} size="md" ff="monospace" c={BRIGHT_TEXT}>
                    {metric.value}
                  </M.Text>
                </M.Box>
              ))}
              <M.Box className={classes.statBox}>
                <M.Text size="xs" c={SECONDARY_TEXT}>
                  {t.pkgPreviewKeys}
                </M.Text>
                <StatusBadge
                  color={preview.has_decryption_keys ? "teal" : "yellow"}
                >
                  {preview.has_decryption_keys
                    ? t.pkgPreviewKeysYes
                    : t.pkgPreviewKeysNo}
                </StatusBadge>
              </M.Box>
            </M.SimpleGrid>

            <M.Group justify="space-between">
              <ActionButton
                secondary
                icon={IconArrowLeft}
                iconSize={14}
                onClick={() => setStep(0)}
              >
                {t.pkgRechooseFile}
              </ActionButton>
              <ActionButton
                icon={IconCheck}
                loading={importPackage.isPending}
                onClick={async () => {
                  if (!filePath) return;
                  try {
                    setInstallReport(await importPackage.mutateAsync(filePath));
                    setStep(2);
                  } catch {}
                }}
              >
                {t.pkgConfirmImport}
              </ActionButton>
            </M.Group>
          </M.Stack>
        ) : null
      ) : (
        <M.Stack align="center" gap="sm" py="md">
          <CategoryIcon
            icon={IconCheck}
            color="teal"
            size={48}
            iconSize={26}
            radius="xl"
          />
          <M.Text fw={600} size="md" c={BRIGHT_TEXT}>
            {t.pkgImportSuccess}
          </M.Text>
          {installReport && (
            <M.Text size="sm" ta="center">
              [{installReport.app_id}] {installReport.message} (
              {installReport.files_written} {t.pkgExportFilesSuffix})
            </M.Text>
          )}
          <M.Group mt="xs">
            <ActionButton secondary onClick={onClose}>
              {t.pkgClose}
            </ActionButton>
            <ActionButton
              onClick={() => {
                setActivePage("library");
                onClose();
              }}
            >
              {t.pkgGoLibrary}
            </ActionButton>
          </M.Group>
        </M.Stack>
      )}
    </M.Stack>
  );
}
