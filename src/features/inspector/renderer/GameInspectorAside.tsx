import { useGameDetailQuery } from "@features/discover/renderer";
import {
  useCompleteDlcsMutation,
  useLibraryQuery,
  useUninstallGameMutation,
  useUpdateDlcsMutation,
} from "@features/library/renderer";
import { useExportPackageMutation } from "@features/packages/renderer";
import { useSourcesQuery } from "@features/sources/renderer";
import { useInstallGameMutation } from "@features/tasks/renderer";
import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  BRIGHT_TEXT,
  CoverImage,
  IconButton,
  Row,
  Split,
  StatusBadge,
} from "@shared/renderer/components/ui";
import { useI18n, useLang } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import { openExternalLink } from "@shared/renderer/lib/utils";
import { steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import {
  IconBox,
  IconCheck,
  IconCopy,
  IconDatabase,
  IconDotsVertical,
  IconDownload,
  IconExternalLink,
  IconFileCode,
  IconFileExport,
  IconRefresh,
  IconTrash,
  IconWorld,
  IconX,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { formatReleaseDate } from "../shared/formatReleaseDate";
import { mergeDlcs } from "../shared/mergeDlcs";
import { useInspectorStore } from ".";
import { DlcManager } from "./DlcManager";
import classes from "./GameInspectorAside.module.css";

export function GameInspectorAside() {
  const t = useI18n();
  const lang = useLang();
  const { selectedAppId, selectedSeed, closeInspector } = useInspectorStore();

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

  const installedStats = libraryItem
    ? [
        {
          icon: IconBox,
          color: "blue" as const,
          label: t.inspDepotLabel,
          value: libraryItem.depot_count,
        },
        {
          icon: IconFileCode,
          color: "cyan" as const,
          label: t.inspManifestLabel,
          value: libraryItem.manifest_count,
        },
      ]
    : [];

  return (
    <M.Stack h="100%" gap={0}>
      <Split px="md" py="xs" className={classes.header}>
        <Row miw={0}>
          <M.Text size="sm" fw={600} c={BRIGHT_TEXT}>
            {t.inspTitle}
          </M.Text>
          <StatusBadge color="gray" ff="monospace">
            #{selectedAppId}
          </StatusBadge>
        </Row>
        <M.Tooltip.Group openDelay={350} closeDelay={120}>
          <Row gap={4} className={classes.noShrink}>
            <IconButton
              size="sm"
              icon={IconExternalLink}
              iconSize={14}
              label={t.inspOpenStore}
              tooltip
              onClick={(event) =>
                void openExternalLink(
                  `https://store.steampowered.com/app/${selectedAppId}`,
                  event,
                )
              }
            />
            <IconButton
              size="sm"
              icon={IconDatabase}
              iconSize={14}
              label={t.inspOpenSteamDb}
              tooltip
              onClick={(event) =>
                void openExternalLink(
                  `https://steamdb.info/app/${selectedAppId}/`,
                  event,
                )
              }
            />
            <IconButton
              size="sm"
              icon={IconRefresh}
              iconSize={14}
              label={t.inspRefreshDetail}
              tooltip
              loading={detailQuery.isFetching && !detailQuery.isLoading}
              onClick={() => void detailQuery.refetch()}
            />
            <IconButton
              size="sm"
              icon={IconX}
              label={t.ariaCloseInspector}
              tooltip={`${t.ariaCloseInspector} (Esc)`}
              onClick={closeInspector}
            />
          </Row>
        </M.Tooltip.Group>
      </Split>

      <div key={selectedAppId} className={classes.body}>
        <M.Stack pt="md" px="md" pb={0} gap="sm" flex={1} mih={0}>
          <M.Box className={classes.coverFrame}>
            <CoverImage
              appId={selectedAppId}
              src={headerUrl}
              alt={title}
              radius={8}
            />
          </M.Box>

          <M.Stack gap={6}>
            <Split align="flex-start">
              <M.Text
                fw={700}
                size="md"
                lineClamp={2}
                c={BRIGHT_TEXT}
                className="selectable"
              >
                {title}
              </M.Text>
              <StatusBadge
                size="sm"
                variant="dot"
                color={isInstalled ? "teal" : "gray"}
                className={classes.noShrink}
              >
                {isInstalled ? t.badgeInstalled : t.badgeNotInstalled}
              </StatusBadge>
            </Split>

            <M.Group gap="xs">
              <M.CopyButton value={String(selectedAppId)}>
                {({ copied, copy }) => (
                  <M.Tooltip label={copied ? t.inspCopyId : t.ariaCopyAppId}>
                    <M.Badge
                      component="button"
                      type="button"
                      size="sm"
                      variant="outline"
                      color={copied ? "teal" : "gray"}
                      className={classes.clickableBadge}
                      aria-label={`${t.ariaCopyAppId} ${selectedAppId}`}
                      rightSection={
                        <AppIcon
                          icon={copied ? IconCheck : IconCopy}
                          size={11}
                        />
                      }
                      onClick={copy}
                    >
                      AppID {selectedAppId}
                    </M.Badge>
                  </M.Tooltip>
                )}
              </M.CopyButton>
              {releaseDate && (
                <StatusBadge size="sm" variant="default">
                  {t.inspReleaseLabel}: {releaseDate}
                </StatusBadge>
              )}
            </M.Group>

            {detailQuery.isLoading && !description ? (
              <M.Stack gap={4} aria-label={t.inspLoadingDetail}>
                <M.Skeleton h={10} w="95%" />
                <M.Skeleton h={10} w="80%" />
              </M.Stack>
            ) : description ? (
              <M.Text size="xs" lh={1.55} lineClamp={3} className="selectable">
                {description}
              </M.Text>
            ) : null}
          </M.Stack>

          {isInstalled && libraryItem && (
            <M.Paper withBorder px="sm" py="xs">
              <Split gap="sm">
                {installedStats.map((stat, index) => (
                  <Row key={stat.label} gap="sm" flex={1}>
                    {index > 0 && <M.Divider orientation="vertical" my={2} />}
                    <Split gap={6} flex={1}>
                      <Row gap={6}>
                        <AppIcon
                          icon={stat.icon}
                          size={14}
                          color={stat.color}
                        />
                        <M.Text size="xs">{stat.label}</M.Text>
                      </Row>
                      <M.Text size="sm" fw={700} ff="monospace" c={BRIGHT_TEXT}>
                        {stat.value}
                      </M.Text>
                    </Split>
                  </Row>
                ))}
              </Split>
              <M.Divider my={6} />
              <M.Tooltip label={sourceDisplayName} openDelay={350}>
                <Split>
                  <Row gap={6} className={classes.noShrink}>
                    <AppIcon icon={IconWorld} size={14} color="teal" />
                    <M.Text size="xs">{t.inspSourceUsed}</M.Text>
                  </Row>
                  <M.Text
                    size="xs"
                    fw={600}
                    lineClamp={1}
                    className="selectable"
                  >
                    {sourceDisplayName}
                  </M.Text>
                </Split>
              </M.Tooltip>
            </M.Paper>
          )}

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

          <Row>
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
                          onConfirm: () => uninstallGame.mutate(selectedAppId),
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
