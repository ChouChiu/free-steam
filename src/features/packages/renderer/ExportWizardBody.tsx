import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  PathPickerInput,
  Row,
  SECONDARY_TEXT,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import {
  DEFAULT_SETTINGS,
  useLibraryQuery,
  useSettingsQuery,
} from "@shared/renderer/queries";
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
  const { data: library = [] } = useLibraryQuery();
  const { data: settings = DEFAULT_SETTINGS } = useSettingsQuery();
  const batchExport = useBatchExportPackagesMutation();

  const [step, setStep] = useState(0);
  const [outputDir, setOutputDir] = useState(settings.export_dir ?? "");
  const [dirError, setDirError] = useState<string | null>(null);
  const [results, setResults] = useState<BatchExportItemResult[]>([]);

  useEffect(() => {
    if (!outputDir && settings.export_dir) setOutputDir(settings.export_dir);
  }, [outputDir, settings.export_dir]);

  const nameByAppId = useMemo(
    () => new Map(library.map((item) => [item.app_id, item.name])),
    [library],
  );
  const successCount = results.filter((item) => item.ok).length;

  return (
    <M.Stack gap="md">
      <M.Stepper size="sm" active={step} allowNextStepsSelect={false}>
        <M.Stepper.Step label={t.pkgStepExportConfig} />
        <M.Stepper.Step label={t.pkgStepExportResult} />
      </M.Stepper>

      {step === 0 ? (
        <M.Stack gap="md">
          <M.Paper withBorder p="sm">
            <M.Stack gap="xs">
              <M.Group justify="space-between">
                <M.Text size="sm" fw={600} c={BRIGHT_TEXT}>
                  {t.pkgExportSelectedCount}
                </M.Text>
                <StatusBadge size="sm" color="blue">
                  {appIds.length}
                </StatusBadge>
              </M.Group>
              <M.ScrollArea.Autosize mah={180} offsetScrollbars>
                <M.Stack gap={4}>
                  {appIds.map((appId) => (
                    <Split key={appId}>
                      <Row miw={0}>
                        <IconPackage
                          size={14}
                          color="var(--mantine-color-text)"
                          aria-hidden="true"
                        />
                        <M.Text size="xs" lineClamp={1}>
                          {nameByAppId.get(appId) ?? `App ${appId}`}
                        </M.Text>
                      </Row>
                      <M.Text size="xs" ff="monospace" c={SECONDARY_TEXT}>
                        {appId}
                      </M.Text>
                    </Split>
                  ))}
                </M.Stack>
              </M.ScrollArea.Autosize>
            </M.Stack>
          </M.Paper>

          <PathPickerInput
            label={t.pkgExportChooseDir}
            placeholder="~/.local/share/free-steam/exports"
            value={outputDir}
            onChange={(value) => {
              setOutputDir(value);
              if (dirError) setDirError(null);
            }}
            error={dirError}
            leftSection={<AppIcon icon={IconFolderOpen} />}
          />

          <M.Group justify="flex-end">
            <ActionButton secondary onClick={onClose}>
              {t.inspCancel}
            </ActionButton>
            <ActionButton
              icon={IconFileZip}
              loading={batchExport.isPending}
              disabled={!appIds.length}
              onClick={() => {
                if (!outputDir.trim()) {
                  setDirError(t.pkgExportDirRequired);
                  return;
                }
                setDirError(null);
                batchExport.mutate(
                  { appIds, outputDir: outputDir.trim() },
                  {
                    onSuccess: (data) => {
                      setResults(data);
                      setStep(1);
                    },
                  },
                );
              }}
            >
              {t.pkgExportStart}
            </ActionButton>
          </M.Group>
        </M.Stack>
      ) : (
        <M.Stack gap="md">
          <M.Alert
            color={successCount === results.length ? "teal" : "yellow"}
            variant="outline"
            icon={<AppIcon icon={IconCheck} size={18} />}
            title={`${t.pkgExportSummary}: ${successCount}/${results.length}`}
          >
            <M.Text size="xs" ff="monospace" className="selectable">
              {outputDir}
            </M.Text>
          </M.Alert>

          <M.ScrollArea.Autosize mah={220} offsetScrollbars>
            <M.Stack gap="xs">
              {results.map((item) => (
                <M.Paper key={item.app_id} withBorder p="xs">
                  <Split>
                    <M.Stack gap={2} miw={0} flex={1}>
                      <M.Text size="xs" fw={600} c={BRIGHT_TEXT} lineClamp={1}>
                        {nameByAppId.get(item.app_id) ?? `App ${item.app_id}`} (
                        {item.app_id})
                      </M.Text>
                      <M.Text
                        size="xs"
                        c={item.ok ? undefined : "red"}
                        lineClamp={1}
                        className="selectable"
                      >
                        {item.ok
                          ? `${item.files_written} ${t.pkgExportFilesSuffix}`
                          : item.error}
                      </M.Text>
                    </M.Stack>
                    <StatusBadge color={item.ok ? "teal" : "red"}>
                      {item.ok ? t.pkgExportOk : t.pkgExportFail}
                    </StatusBadge>
                  </Split>
                </M.Paper>
              ))}
            </M.Stack>
          </M.ScrollArea.Autosize>

          <M.Group justify="flex-end">
            <ActionButton onClick={onClose}>{t.pkgClose}</ActionButton>
          </M.Group>
        </M.Stack>
      )}
    </M.Stack>
  );
}
