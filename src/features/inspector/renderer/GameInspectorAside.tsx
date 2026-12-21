import { useGameDetailQuery } from "@features/discover/renderer";
import {
  useLibraryQuery,
  useUpdateDlcsMutation,
} from "@features/library/renderer";
import {
  ActionIcon,
  Badge,
  Divider,
  Group,
  Stack,
  Text,
  Tooltip,
} from "@mantine/core";
import { useI18n } from "@shared/renderer/i18n";
import { openExternalLink } from "@shared/renderer/lib/desktop";
import { steamHeaderUrl } from "@shared/steam/smartQuery.ts";
import {
  IconDatabase,
  IconExternalLink,
  IconRefresh,
  IconX,
} from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { mergeDlcs } from "../shared/mergeDlcs";
import { DlcManager } from "./DlcManager";
import classes from "./GameInspectorAside.module.css";
import { InspectorActions } from "./InspectorActions";
import { InspectorHeader } from "./InspectorHeader";
import { InspectorStats } from "./InspectorStats";
import { useInspectorStore } from "./store";

export function GameInspectorAside() {
  const t = useI18n();
  const selectedAppId = useInspectorStore((s) => s.selectedAppId);
  const selectedSeed = useInspectorStore((s) => s.selectedSeed);
  const closeInspector = useInspectorStore((s) => s.closeInspector);

  const { data: libraryItems = [] } = useLibraryQuery();
  const {
    data: detail = null,
    isLoading: loadingDetail,
    isFetching: fetchingDetail,
    refetch: refetchDetail,
  } = useGameDetailQuery(selectedAppId);
  const updateDlcs = useUpdateDlcsMutation();

  const [sourceOverrides, setSourceOverrides] = useState<
    Record<number, string>
  >({});

  const libraryItem = useMemo(
    () => libraryItems.find((i) => i.app_id === selectedAppId) ?? null,
    [libraryItems, selectedAppId],
  );

  const mergedDlcs = useMemo(
    () => mergeDlcs(libraryItem, detail),
    [detail, libraryItem],
  );

  if (selectedAppId == null) {
    return null;
  }

  const selectedSource = sourceOverrides[selectedAppId] ?? "auto";
  const setSelectedSource = (src: string) =>
    setSourceOverrides((prev) => ({ ...prev, [selectedAppId]: src }));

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
  const shortDesc =
    detail?.short_description ?? libraryItem?.short_description ?? "";
  const releaseDate = detail?.release_date ?? libraryItem?.release_date ?? "";
  const installed = libraryItem !== null;
  const installedDlcIds = libraryItem?.installed_dlc_ids ?? [];

  const storeUrl = `https://store.steampowered.com/app/${selectedAppId}`;
  const steamDbUrl = `https://steamdb.info/app/${selectedAppId}/`;

  return (
    <Stack h="100%" gap={0}>
      <Group
        justify="space-between"
        px="md"
        py="xs"
        wrap="nowrap"
        className={classes.header}
      >
        <Group gap="xs" wrap="nowrap" miw={0}>
          <Text size="sm" fw={600} c="var(--mantine-color-bright)">
            {t.inspTitle}
          </Text>
          <Badge size="xs" variant="outline" color="gray" ff="monospace">
            #{selectedAppId}
          </Badge>
        </Group>
        <Tooltip.Group openDelay={350} closeDelay={120}>
          <Group gap={4} wrap="nowrap" className={classes.noShrink}>
            <Tooltip label={t.inspOpenStore}>
              <ActionIcon
                variant="default"
                size="sm"
                aria-label={t.inspOpenStore}
                onClick={(e) => openExternalLink(storeUrl, e)}
              >
                <IconExternalLink size={14} aria-hidden="true" />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t.inspOpenSteamDb}>
              <ActionIcon
                variant="default"
                size="sm"
                aria-label={t.inspOpenSteamDb}
                onClick={(e) => openExternalLink(steamDbUrl, e)}
              >
                <IconDatabase size={14} aria-hidden="true" />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={t.inspRefreshDetail}>
              <ActionIcon
                variant="default"
                size="sm"
                loading={fetchingDetail && !loadingDetail}
                aria-label={t.inspRefreshDetail}
                onClick={() => void refetchDetail()}
              >
                <IconRefresh size={14} aria-hidden="true" />
              </ActionIcon>
            </Tooltip>
            <Tooltip label={`${t.ariaCloseInspector} (Esc)`}>
              <ActionIcon
                variant="default"
                size="sm"
                onClick={closeInspector}
                aria-label={t.ariaCloseInspector}
              >
                <IconX size={15} aria-hidden="true" />
              </ActionIcon>
            </Tooltip>
          </Group>
        </Tooltip.Group>
      </Group>

      <div key={selectedAppId} className={classes.content}>
        <Stack pt="md" px="md" pb={0} gap="sm" flex={1} mih={0}>
          <InspectorHeader
            appId={selectedAppId}
            title={title}
            headerUrl={headerUrl}
            installed={installed}
            releaseDate={releaseDate}
            shortDesc={shortDesc}
            loadingDetail={loadingDetail}
          />

          {installed && libraryItem ? (
            <InspectorStats libraryItem={libraryItem} />
          ) : null}

          <InspectorActions
            appId={selectedAppId}
            title={title}
            installed={installed}
            selectedSource={selectedSource}
            onSelectSource={setSelectedSource}
          />

          <Divider />

          <DlcManager
            key={`${selectedAppId}-${installedDlcIds.join(",")}`}
            dlcs={mergedDlcs}
            installedDlcIds={installedDlcIds}
            installed={installed}
            saving={updateDlcs.isPending}
            onSave={(dlcIds) =>
              updateDlcs.mutate({ appId: selectedAppId, dlcIds })
            }
          />
        </Stack>
      </div>
    </Stack>
  );
}
