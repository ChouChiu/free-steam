import { useHealthReportQuery } from "@features/settings/renderer";
import { useShellStore } from "@features/shell/renderer";
import {
  Alert,
  Badge,
  Box,
  Button,
  Group,
  Loader,
  Paper,
  SimpleGrid,
  Stack,
  Stepper,
  Text,
  ThemeIcon,
} from "@mantine/core";
import { CoverImage } from "@shared/renderer/components/CoverImage";
import { useI18n } from "@shared/renderer/i18n";
import { openDialog } from "@shared/renderer/lib/desktop";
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
import classes from "./PackageWizardModal.module.css";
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
  const { data: healthReport = null } = useHealthReportQuery();
  const setActivePage = useShellStore((s) => s.setActivePage);
  const inspectPkg = useInspectPackageMutation();
  const importPkg = useImportPackagePathMutation();

  const [step, setStep] = useState(0);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [preview, setPreview] = useState<PackagePreview | null>(null);
  const [inspectError, setInspectError] = useState<string | null>(null);
  const [report, setReport] = useState<InstallReport | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const { mutateAsync: inspectMutateAsync } = inspectPkg;
  const inspectFile = useCallback(
    async (path: string) => {
      setSelectedPath(path);
      setInspectError(null);
      setPreview(null);
      setStep(1);
      try {
        const result = await inspectMutateAsync(path);
        setPreview(result);
      } catch (err) {
        setInspectError(String(err));
      }
    },
    [inspectMutateAsync],
  );

  useEffect(() => {
    if (initialPath) {
      void inspectFile(initialPath);
    }
  }, [initialPath, inspectFile]);

  const handlePick = async () => {
    const picked = await openDialog({
      filters: [{ name: "Manifest Package", extensions: ["zip", "lua"] }],
    });
    if (picked) {
      await inspectFile(picked);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!dragActive) setDragActive(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    const filePath = window.api?.system?.getPathForFile?.(file);
    if (filePath) {
      void inspectFile(filePath);
    }
  };

  const handleConfirm = async () => {
    if (!selectedPath) return;
    try {
      const res = await importPkg.mutateAsync(selectedPath);
      setReport(res);
      setStep(2);
    } catch {
      // toast handled by mutation
    }
  };

  return (
    <Stack gap="md">
      <Stepper active={step} allowNextStepsSelect={false}>
        <Stepper.Step label={t.pkgStepSelect} />
        <Stepper.Step label={t.pkgStepPreview} />
        <Stepper.Step label={t.pkgStepDone} />
      </Stepper>

      {step === 0 ? (
        <Paper
          p="xl"
          withBorder
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`${classes.dropArea} ${dragActive ? classes.dropAreaActive : ""}`}
        >
          <Stack align="center" gap="sm">
            <ThemeIcon size={48} radius="xl" variant="default" color="blue">
              <IconUpload size={24} aria-hidden="true" />
            </ThemeIcon>
            <Text
              fw={600}
              size="sm"
              ta="center"
              c="var(--mantine-color-bright)"
            >
              {t.pkgDropTitle}
            </Text>
            <Text size="xs" ta="center">
              {t.pkgDropSubtitle}
            </Text>
            <Button
              mt="xs"
              leftSection={<IconFileImport size={16} aria-hidden="true" />}
              onClick={() => void handlePick()}
            >
              {t.pkgPickFile}
            </Button>
          </Stack>
        </Paper>
      ) : step === 1 ? (
        inspectPkg.isPending ? (
          <Stack align="center" py="xl" gap="xs">
            <Loader size="sm" color="blue" />
            <Text size="sm">{t.pkgPreviewLoading}</Text>
          </Stack>
        ) : inspectError ? (
          <Stack gap="md">
            <Alert
              color="red"
              variant="outline"
              icon={<IconAlertCircle size={18} aria-hidden="true" />}
              title={t.errPrefix}
            >
              <Text size="xs" className="selectable">
                {inspectError}
              </Text>
            </Alert>
            <Group justify="flex-end">
              <Button
                variant="default"
                leftSection={<IconArrowLeft size={14} aria-hidden="true" />}
                onClick={() => setStep(0)}
              >
                {t.pkgRechooseFile}
              </Button>
            </Group>
          </Stack>
        ) : preview ? (
          <Stack gap="md">
            <Paper withBorder p="sm">
              <Group wrap="nowrap" gap="md" align="flex-start">
                <Box w={140} className="no-shrink">
                  <CoverImage
                    src={steamHeaderUrl(preview.app_id)}
                    alt={`App ${preview.app_id}`}
                    radius={6}
                  />
                </Box>
                <Stack gap={6} miw={0} flex={1}>
                  <Group gap="xs" wrap="nowrap">
                    <Text
                      fw={600}
                      size="sm"
                      c="var(--mantine-color-bright)"
                      lineClamp={1}
                    >
                      {preview.source_path.split(/[/\\]/).pop() ??
                        preview.source_path}
                    </Text>
                    <Badge size="xs" variant="outline" color="blue">
                      .{preview.file_kind}
                    </Badge>
                  </Group>
                  <Text size="xs" ff="monospace">
                    {t.pkgPreviewAppId}: {preview.app_id}
                  </Text>
                  <Text size="xs">
                    {t.pkgPreviewBackend}:{" "}
                    <Text component="span" fw={500} c="inherit">
                      {healthReport?.active_backend_name ?? "-"}
                    </Text>
                  </Text>
                </Stack>
              </Group>
            </Paper>

            <SimpleGrid cols={2} spacing="xs">
              <Box className={classes.statBox}>
                <Text size="xs">{t.pkgPreviewDepots}</Text>
                <Text
                  fw={600}
                  size="sm"
                  ff="monospace"
                  c="var(--mantine-color-bright)"
                >
                  {preview.depot_count}
                </Text>
              </Box>
              <Box className={classes.statBox}>
                <Text size="xs">{t.pkgPreviewManifests}</Text>
                <Text
                  fw={600}
                  size="sm"
                  ff="monospace"
                  c="var(--mantine-color-bright)"
                >
                  {preview.manifest_count}
                </Text>
              </Box>
              <Box className={classes.statBox}>
                <Text size="xs">{t.pkgPreviewDlcs}</Text>
                <Text
                  fw={600}
                  size="sm"
                  ff="monospace"
                  c="var(--mantine-color-bright)"
                >
                  {preview.dlc_ids.length}
                </Text>
              </Box>
              <Box className={classes.statBox}>
                <Text size="xs">{t.pkgPreviewKeys}</Text>
                <Badge
                  size="xs"
                  variant="outline"
                  color={preview.has_decryption_keys ? "teal" : "yellow"}
                >
                  {preview.has_decryption_keys
                    ? t.pkgPreviewKeysYes
                    : t.pkgPreviewKeysNo}
                </Badge>
              </Box>
            </SimpleGrid>

            <Group justify="space-between">
              <Button
                variant="default"
                leftSection={<IconArrowLeft size={14} aria-hidden="true" />}
                onClick={() => setStep(0)}
              >
                {t.pkgRechooseFile}
              </Button>
              <Button
                loading={importPkg.isPending}
                leftSection={<IconCheck size={15} aria-hidden="true" />}
                onClick={() => void handleConfirm()}
              >
                {t.pkgConfirmImport}
              </Button>
            </Group>
          </Stack>
        ) : null
      ) : (
        <Stack align="center" gap="sm" py="md">
          <ThemeIcon size={48} radius="xl" variant="default" color="teal">
            <IconCheck size={26} aria-hidden="true" />
          </ThemeIcon>
          <Text fw={600} size="md" c="var(--mantine-color-bright)">
            {t.pkgImportSuccess}
          </Text>
          {report ? (
            <Text size="sm" ta="center">
              [{report.app_id}] {report.message} ({report.files_written}{" "}
              {t.pkgExportFilesSuffix})
            </Text>
          ) : null}
          <Group mt="xs">
            <Button variant="default" onClick={onClose}>
              {t.pkgClose}
            </Button>
            <Button
              onClick={() => {
                setActivePage("library");
                onClose();
              }}
            >
              {t.pkgGoLibrary}
            </Button>
          </Group>
        </Stack>
      )}
    </Stack>
  );
}
