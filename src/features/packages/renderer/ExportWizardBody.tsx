import { useLibraryQuery } from "@features/library/renderer";
import {
  DEFAULT_SETTINGS,
  useSettingsQuery,
} from "@features/settings/renderer";
import {
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  ScrollArea,
  Stack,
  Stepper,
  Text,
} from "@mantine/core";
import { PathPickerInput } from "@shared/renderer/components/PathPickerInput";
import { useI18n } from "@shared/renderer/i18n";
import type { BatchExportItemResult } from "@shared/types/index.ts";
import {
  IconCheck,
  IconFileZip,
  IconFolderOpen,
  IconPackage,
} from "@tabler/icons-react";
import { useEffect, useMemo, useState } from "react";
import { useBatchExportPackagesMutation } from "./queries";

export function ExportWizardBody({
  appIds,
  onClose,
}: {
  appIds: number[];
  onClose: () => void;
}) {
  const t = useI18n();
  const { data: libraryItems = [] } = useLibraryQuery();
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const batchExport = useBatchExportPackagesMutation();

  const [step, setStep] = useState(0);
  const [outputDir, setOutputDir] = useState(settings.export_dir ?? "");
  const [dirError, setDirError] = useState<string | null>(null);
  const [results, setResults] = useState<BatchExportItemResult[]>([]);

  useEffect(() => {
    if (!outputDir && settings.export_dir) {
      setOutputDir(settings.export_dir);
    }
  }, [outputDir, settings.export_dir]);

  const gameNameMap = useMemo(() => {
    const map = new Map<number, string>();
    for (const item of libraryItems) {
      map.set(item.app_id, item.name);
    }
    return map;
  }, [libraryItems]);

  const handleExport = async () => {
    const trimmed = outputDir.trim();
    if (!trimmed) {
      setDirError(t.pkgExportDirRequired);
      return;
    }
    setDirError(null);
    try {
      const res = await batchExport.mutateAsync({
        appIds,
        outputDir: trimmed,
      });
      setResults(res);
      setStep(1);
    } catch {
      // toast handled by mutation
    }
  };

  const successCount = results.filter((r) => r.ok).length;

  return (
    <Stack gap="md">
      <Stepper active={step} allowNextStepsSelect={false}>
        <Stepper.Step label={t.pkgStepExportConfig} />
        <Stepper.Step label={t.pkgStepExportResult} />
      </Stepper>

      {step === 0 ? (
        <Stack gap="md">
          <Paper withBorder p="sm">
            <Stack gap="xs">
              <Group justify="space-between">
                <Text size="sm" fw={600} c="var(--mantine-color-bright)">
                  {t.pkgExportSelectedCount}
                </Text>
                <Badge size="sm" variant="outline" color="blue">
                  {appIds.length}
                </Badge>
              </Group>
              <ScrollArea.Autosize mah={180} offsetScrollbars>
                <Stack gap={4}>
                  {appIds.map((id) => (
                    <Group
                      key={id}
                      justify="space-between"
                      wrap="nowrap"
                      gap="xs"
                    >
                      <Group gap="xs" wrap="nowrap" miw={0}>
                        <IconPackage
                          size={14}
                          color="var(--mantine-color-text)"
                          aria-hidden="true"
                        />
                        <Text size="xs" lineClamp={1}>
                          {gameNameMap.get(id) ?? `App ${id}`}
                        </Text>
                      </Group>
                      <Text size="xs" ff="monospace">
                        {id}
                      </Text>
                    </Group>
                  ))}
                </Stack>
              </ScrollArea.Autosize>
            </Stack>
          </Paper>

          <PathPickerInput
            label={t.pkgExportChooseDir}
            placeholder="~/.local/share/free-steam/exports"
            value={outputDir}
            onChange={(val) => {
              setOutputDir(val);
              if (dirError) setDirError(null);
            }}
            error={dirError}
            leftSection={<IconFolderOpen size={15} aria-hidden="true" />}
          />

          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              {t.inspCancel}
            </Button>
            <Button
              loading={batchExport.isPending}
              disabled={appIds.length === 0}
              leftSection={<IconFileZip size={15} aria-hidden="true" />}
              onClick={() => void handleExport()}
            >
              {t.pkgExportStart}
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="md">
          <Alert
            color={successCount === results.length ? "teal" : "yellow"}
            variant="outline"
            icon={<IconCheck size={18} aria-hidden="true" />}
            title={`${t.pkgExportSummary}: ${successCount}/${results.length}`}
          >
            <Text size="xs" ff="monospace" className="selectable">
              {outputDir}
            </Text>
          </Alert>

          <ScrollArea.Autosize mah={220} offsetScrollbars>
            <Stack gap="xs">
              {results.map((r) => (
                <Paper key={r.app_id} withBorder p="xs">
                  <Group justify="space-between" wrap="nowrap" gap="xs">
                    <Stack gap={2} miw={0} flex={1}>
                      <Text
                        size="xs"
                        fw={600}
                        c="var(--mantine-color-bright)"
                        lineClamp={1}
                      >
                        {gameNameMap.get(r.app_id) ?? `App ${r.app_id}`} (
                        {r.app_id})
                      </Text>
                      <Text
                        size="xs"
                        c={r.ok ? undefined : "red"}
                        lineClamp={1}
                        className="selectable"
                      >
                        {r.ok
                          ? `${r.files_written} ${t.pkgExportFilesSuffix}`
                          : r.error}
                      </Text>
                    </Stack>
                    <Badge
                      size="xs"
                      variant="outline"
                      color={r.ok ? "teal" : "red"}
                    >
                      {r.ok ? t.pkgExportOk : t.pkgExportFail}
                    </Badge>
                  </Group>
                </Paper>
              ))}
            </Stack>
          </ScrollArea.Autosize>

          <Group justify="flex-end">
            <Button onClick={onClose}>{t.pkgClose}</Button>
          </Group>
        </Stack>
      )}
    </Stack>
  );
}
