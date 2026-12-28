import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  IconButton,
  Row,
} from "@shared/renderer/components/ui";
import { useI18n, useLang } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import {
  useCompleteDlcsMutation,
  useExportPackageMutation,
  useGameDetailQuery,
  useInstallGameMutation,
  useLibraryQuery,
  useSourcesQuery,
  useUninstallGameMutation,
  useUpdateDlcsMutation,
} from "@shared/renderer/queries";
import { useInspectorStore } from "@shared/renderer/state";
import { steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import {
  IconDotsVertical,
  IconDownload,
  IconFileExport,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { formatReleaseDate } from "../shared/formatReleaseDate";
import { mergeDlcs } from "../shared/mergeDlcs";
import { DlcManager } from "./DlcManager";
import classes from "./GameInspectorAside.module.css";
import { InspectorHeaderBar, InspectorSummarySection } from "./InspectorHeader";

export function GameInspectorAside({
  immersiveTitleBar = false,
}: {
  immersiveTitleBar?: boolean;
}) {
  const t = useI18n();
  const lang = useLang();
  const selectedAppId = useInspectorStore((state) => state.selectedAppId);
  const selectedSeed = useInspectorStore((state) => state.selectedSeed);
  const closeInspector = useInspectorStore((state) => state.closeInspector);

  const { data: library = [] } = useLibraryQuery();
  const { data: sources = [] } = useSourcesQuery();
  const detailQuery = useGameDetailQuery(selectedAppId);
  const updateDlcs = useUpdateDlcsMutation();
  const completeDlcs = useCompleteDlcsMutation();
  const installGame = useInstallGameMutation();
  const exportPackage = useExportPackageMutation();
  const uninstallGame = useUninstallGameMutation();

  const [sourceOverrides, setSourceOverrides] = useState<
    Record<number, string>
  >({});

  const libraryItem = useMemo(
    () => library.find((item) => item.app_id === selectedAppId) ?? null,
    [library, selectedAppId],
  );
  const mergedDlcs = useMemo(
    () => mergeDlcs(libraryItem, detailQuery.data ?? null),
    [detailQuery.data, libraryItem],
  );

  if (selectedAppId == null) return null;

  const detail = detailQuery.data ?? null;
  const selectedSourceId = sourceOverrides[selectedAppId] ?? "auto";
  const title =
    detail?.name ??
    libraryItem?.name ??
    selectedSeed?.name ??
    `App ${selectedAppId}`;
  const headerUrl =
    detail?.header_url ??
    libraryItem?.header_url ??
    selectedSeed?.header_url ??
    steamHeaderUrl(selectedAppId);
  const description =
    detail?.short_description ?? libraryItem?.short_description ?? "";
  const releaseDate = formatReleaseDate(
    detail?.release_date ?? libraryItem?.release_date ?? "",
    lang,
  );
  const isInstalled = libraryItem !== null;
  const installedDlcIds = libraryItem?.installed_dlc_ids ?? [];
  const sourceDisplayName =
    sources.find((source) => source.id === libraryItem?.source_id)?.name ??
    (libraryItem?.source_id || "-");

  const runInstallAction = (action: "install" | "update") =>
    installGame.mutate({
      appId: selectedAppId,
      gameName: title,
      action,
      preferredSourceId: selectedSourceId === "auto" ? null : selectedSourceId,
    });

  return (
    <M.Stack h="100%" gap={0}>
      <InspectorHeaderBar
        appId={selectedAppId}
        immersiveTitleBar={immersiveTitleBar}
        onClose={closeInspector}
      />

      <div key={selectedAppId} className={classes.body}>
        <M.Stack pt="md" px="md" pb={0} gap="md" flex={1} mih={0}>
          <InspectorSummarySection
            appId={selectedAppId}
            title={title}
            headerUrl={headerUrl}
            description={description}
            releaseDate={releaseDate}
            isInstalled={isInstalled}
            isLoadingDetail={detailQuery.isLoading}
            refreshing={detailQuery.isFetching && !detailQuery.isLoading}
            onRefresh={() => void detailQuery.refetch()}
            libraryItem={libraryItem}
            sourceDisplayName={sourceDisplayName}
          />

          <M.Stack gap="xs">
            <M.Select
              label={t.inspSourceLabel}
              data={[
                { value: "auto", label: t.inspSourceAuto },
                ...sources
                  .filter((source) => source.enabled)
                  .map((source) => ({ value: source.id, label: source.name })),
              ]}
              value={selectedSourceId}
              onChange={(value) =>
                setSourceOverrides((prev) => ({
                  ...prev,
                  [selectedAppId]: value ?? "auto",
                }))
              }
            />

            <Row gap="xs">
              {isInstalled ? (
                <>
                  <ActionButton
                    size="sm"
                    flex={1}
                    icon={IconRefresh}
                    loading={installGame.isPending}
                    onClick={() => runInstallAction("update")}
                  >
                    {t.inspUpdate}
                  </ActionButton>
                  <ActionButton
                    secondary
                    size="sm"
                    icon={IconFileExport}
                    loading={exportPackage.isPending}
                    onClick={() => exportPackage.mutate(selectedAppId)}
                  >
                    {t.inspExport}
                  </ActionButton>
                  <M.Menu
                    position="bottom-end"
                    withinPortal
                    floatingStrategy="fixed"
                  >
                    <M.Menu.Target>
                      <IconButton
                        size="input-sm"
                        icon={IconDotsVertical}
                        iconSize={16}
                        label={t.inspMore}
                      />
                    </M.Menu.Target>
                    <M.Menu.Dropdown>
                      <M.Menu.Item
                        color="red"
                        leftSection={<AppIcon icon={IconTrash} size={14} />}
                        onClick={() =>
                          openConfirmModal({
                            title: t.inspUninstallTitle,
                            message: `${title} (${selectedAppId}) — ${t.inspUninstallBody}`,
                            confirmLabel: t.inspConfirmRemove,
                            cancelLabel: t.inspCancel,
                            confirmColor: "red",
                            onConfirm: () =>
                              uninstallGame.mutate(selectedAppId),
                          })
                        }
                      >
                        {t.inspUninstall}
                      </M.Menu.Item>
                    </M.Menu.Dropdown>
                  </M.Menu>
                </>
              ) : (
                <ActionButton
                  size="sm"
                  flex={1}
                  icon={IconDownload}
                  loading={installGame.isPending}
                  onClick={() => runInstallAction("install")}
                >
                  {t.inspInstall}
                </ActionButton>
              )}
            </Row>
          </M.Stack>

          <M.Divider />

          <DlcManager
            key={`${selectedAppId}-${installedDlcIds.join(",")}`}
            dlcs={mergedDlcs}
            installedIds={installedDlcIds}
            isInstalled={isInstalled}
            isSaving={updateDlcs.isPending || completeDlcs.isPending}
            isCompleting={completeDlcs.isPending}
            onSave={(dlcIds) => {
              const prevSet = new Set(installedDlcIds);
              const addedNew = dlcIds.some((id) => !prevSet.has(id));
              if (addedNew) {
                completeDlcs.mutate({ appId: selectedAppId, dlcIds });
              } else {
                updateDlcs.mutate({ appId: selectedAppId, dlcIds });
              }
            }}
            onComplete={(dlcIds) =>
              completeDlcs.mutate({ appId: selectedAppId, dlcIds })
            }
          />
        </M.Stack>
      </div>
    </M.Stack>
  );
}
