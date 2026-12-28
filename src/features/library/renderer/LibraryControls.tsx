import * as M from "@mantine/core";
import {
  ActionButton,
  AppIcon,
  Row,
  SearchInput,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import type { LibraryItem } from "@shared/types/index.ts";
import {
  IconFileZip,
  IconLayoutGrid,
  IconList,
  IconRefresh,
  IconTrash,
} from "@tabler/icons-react";
import type { RefObject } from "react";
import classes from "./LibraryPage.module.css";
import type {
  LibraryFilterKey,
  LibrarySortKey,
  LibraryViewMode,
} from "./state";

function renderViewOption(
  value: LibraryViewMode,
  label: string,
  Icon: typeof IconLayoutGrid,
) {
  return {
    value,
    label: (
      <M.Tooltip label={label}>
        <Row gap={4}>
          <AppIcon icon={Icon} />
          <M.VisuallyHidden>{label}</M.VisuallyHidden>
        </Row>
      </M.Tooltip>
    ),
  };
}

export function LibraryToolbar({
  searchInputRef,
  query,
  onQueryChange,
  filterBy,
  onFilterChange,
  sortBy,
  onSortChange,
  viewMode,
  onViewModeChange,
}: {
  searchInputRef: RefObject<HTMLInputElement | null>;
  query: string;
  onQueryChange: (value: string) => void;
  filterBy: LibraryFilterKey;
  onFilterChange: (value: LibraryFilterKey) => void;
  sortBy: LibrarySortKey;
  onSortChange: (value: LibrarySortKey) => void;
  viewMode: LibraryViewMode;
  onViewModeChange: (value: LibraryViewMode) => void;
}) {
  const t = useI18n();
  return (
    <M.Group gap="xs" align="center" wrap="wrap">
      <SearchInput
        inputRef={searchInputRef}
        value={query}
        onChange={onQueryChange}
        placeholder={t.libSearchPlaceholder}
        aria-label={t.libSearchPlaceholder}
        className={classes.searchField}
      />
      <M.Group
        gap="xs"
        align="center"
        wrap="wrap"
        className={classes.controlsGroup}
      >
        <M.SegmentedControl
          size="sm"
          aria-label={t.ariaLibraryFilter}
          value={filterBy}
          onChange={(value) => onFilterChange(value as LibraryFilterKey)}
          data={[
            { label: t.libFilterAll, value: "all" },
            { label: t.libFilterWithDlc, value: "with_dlc" },
          ]}
        />
        <M.Select
          w={128}
          aria-label={t.ariaLibrarySort}
          value={sortBy}
          onChange={(value) =>
            onSortChange((value as LibrarySortKey) ?? "name")
          }
          data={[
            { label: t.libSortName, value: "name" },
            { label: t.libSortAppId, value: "appid" },
            { label: t.libSortDlc, value: "dlc" },
          ]}
        />
        <M.SegmentedControl
          size="sm"
          aria-label={t.ariaLibraryView}
          value={viewMode}
          onChange={(value) => onViewModeChange(value as LibraryViewMode)}
          data={[
            renderViewOption("grid", t.libViewGrid, IconLayoutGrid),
            renderViewOption("list", t.libViewList, IconList),
          ]}
        />
      </M.Group>
    </M.Group>
  );
}

export function BatchActionBar({
  opened,
  displayedCount,
  checkedIds,
  library,
  visibleGames,
  isCompact,
  inspectorOffset,
  isUpdating,
  isUninstalling,
  onSelectAll,
  onBatchUpdate,
  onBatchExport,
  onBatchUninstall,
  onExit,
}: {
  opened: boolean;
  displayedCount: number;
  checkedIds: Set<number>;
  library: LibraryItem[];
  visibleGames: LibraryItem[];
  isCompact: boolean;
  inspectorOffset: number;
  isUpdating: boolean;
  isUninstalling: boolean;
  onSelectAll: (ids: Set<number>) => void;
  onBatchUpdate: (
    items: {
      app_id: number;
      game_name: string;
      preferred_source_id: string | null;
      dlc_ids: number[];
    }[],
  ) => void;
  onBatchExport: (ids: number[]) => void;
  onBatchUninstall: (ids: number[]) => void;
  onExit: () => void;
}) {
  const t = useI18n();
  return (
    <M.ActionBar
      opened={opened}
      data-library-batch-open={opened || undefined}
      onClose={onExit}
      closeOnEscape
      shadow="md"
      position={{
        bottom: 52,
        left: isCompact ? 0 : 244,
        right: inspectorOffset,
      }}
      aria-label={t.libBatchMode}
      announcement={`${displayedCount} ${t.libBatchSelected}`}
    >
      <M.Text size="sm" fw={500} className={classes.nowrap}>
        {displayedCount} {t.libBatchSelected}
      </M.Text>
      <ActionButton
        secondary
        size="compact-sm"
        onClick={() =>
          onSelectAll(new Set(visibleGames.map((item) => item.app_id)))
        }
      >
        {t.libBatchSelectAll}
      </ActionButton>
      <M.ActionBar.Divider />
      <ActionButton
        secondary
        size="compact-sm"
        icon={IconRefresh}
        iconSize={14}
        disabled={!checkedIds.size}
        loading={isUpdating}
        onClick={() => {
          const items = library
            .filter((item) => checkedIds.has(item.app_id))
            .map((item) => ({
              app_id: item.app_id,
              game_name: item.name,
              preferred_source_id: item.source_id || null,
              dlc_ids: item.installed_dlc_ids,
            }));
          if (!items.length) return;
          onBatchUpdate(items);
          onExit();
        }}
      >
        {t.libBatchUpdate}
      </ActionButton>
      <ActionButton
        secondary
        size="compact-sm"
        icon={IconFileZip}
        iconSize={14}
        disabled={!checkedIds.size}
        onClick={() => onBatchExport([...checkedIds])}
      >
        {t.libBatchExport}
      </ActionButton>
      <ActionButton
        secondary
        size="compact-sm"
        c="red"
        icon={IconTrash}
        iconSize={14}
        disabled={!checkedIds.size}
        loading={isUninstalling}
        onClick={() => {
          const ids = [...checkedIds];
          if (!ids.length) return;
          openConfirmModal({
            title: `${t.libBatchUninstallTitle} (${ids.length})`,
            message: t.libBatchUninstallBody,
            confirmLabel: t.inspConfirmRemove,
            cancelLabel: t.inspCancel,
            confirmColor: "red",
            onConfirm: () => onBatchUninstall(ids),
          });
        }}
      >
        {t.libBatchUninstall}
      </ActionButton>
      <M.ActionBar.CloseButton aria-label={t.libBatchExit} />
    </M.ActionBar>
  );
}
