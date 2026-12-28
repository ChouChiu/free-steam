import * as M from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { ActionButton, PageFrame, Row } from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import {
  useBatchInstallGamesMutation,
  useBatchUninstallGamesMutation,
  useInstallGameMutation,
  useLibraryQuery,
  usePrefetchGameDetail,
} from "@shared/renderer/queries";
import {
  useInspectorStore,
  usePackagesStore,
  useShellStore,
} from "@shared/renderer/state";
import type { LibraryItem } from "@shared/types/index.ts";
import { IconBooks, IconChecklist } from "@tabler/icons-react";
import {
  type RefObject,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { filterAndSortLibrary } from "../shared/libraryFilters";
import type { LibraryItemProps } from "./GameItems";
import { LibraryContent } from "./LibraryContent";
import { BatchActionBar, LibraryToolbar } from "./LibraryControls";
import { useLibraryStore } from "./state";
import {
  useLibraryKeyboardNav,
  useVirtualizedGridLayout,
} from "./useLibraryNavigation";

export function LibraryPage({
  searchInputRef,
}: {
  searchInputRef: RefObject<HTMLInputElement | null>;
}) {
  const t = useI18n();
  const isCompact = useMediaQuery("(max-width: 48em)") ?? false;
  const useInspectorDrawer = useMediaQuery("(max-width: 68em)") ?? false;

  const { data: library = [], isLoading, isFetching } = useLibraryQuery();
  const installGame = useInstallGameMutation();
  const batchInstall = useBatchInstallGamesMutation();
  const batchUninstall = useBatchUninstallGamesMutation();

  const inspectorOpen = useInspectorStore((state) => state.inspectorOpen);
  const selectedAppId = useInspectorStore((state) => state.selectedAppId);
  const selectGame = useInspectorStore((state) => state.selectGame);
  const prefetchDetail = usePrefetchGameDetail();
  const setActivePage = useShellStore((state) => state.setActivePage);
  const openImportWizard = usePackagesStore((state) => state.openImportWizard);
  const openExportWizard = usePackagesStore((state) => state.openExportWizard);

  const viewMode = useLibraryStore((state) => state.viewMode);
  const setViewMode = useLibraryStore((state) => state.setViewMode);
  const sortBy = useLibraryStore((state) => state.sortBy);
  const setSortBy = useLibraryStore((state) => state.setSortBy);
  const filterBy = useLibraryStore((state) => state.filterBy);
  const setFilterBy = useLibraryStore((state) => state.setFilterBy);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const revealRef = useRef<((index: number) => void) | null>(null);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [batchMode, setBatchMode] = useState(false);
  const [checkedIds, setCheckedIds] = useState<Set<number>>(() => new Set());
  const [lastBatchCount, setLastBatchCount] = useState(0);

  const visibleGames = useMemo(
    () =>
      filterAndSortLibrary(library, { query: deferredQuery, filterBy, sortBy }),
    [deferredQuery, filterBy, library, sortBy],
  );

  useEffect(() => {
    if (batchMode) setLastBatchCount(checkedIds.size);
  }, [batchMode, checkedIds.size]);

  const { shouldVirtualize, columns, rows, estimatedRowHeight } =
    useVirtualizedGridLayout(scrollRef, visibleGames, viewMode === "grid");

  useLibraryKeyboardNav({
    items: visibleGames,
    selectedAppId,
    onSelect: selectGame,
    scrollRef,
    revealRef,
    columns: viewMode === "grid" ? columns : 1,
    movesFocus: !useInspectorDrawer,
    enabled: !batchMode,
  });

  const toggleChecked = useCallback((appId: number) => {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) next.delete(appId);
      else next.add(appId);
      return next;
    });
  }, []);

  const { mutate: installMutate } = installGame;
  const quickUpdate = useCallback(
    (item: LibraryItem) =>
      installMutate({
        appId: item.app_id,
        gameName: item.name,
        action: "update",
        preferredSourceId: item.source_id || null,
        dlcIds: item.installed_dlc_ids,
      }),
    [installMutate],
  );

  const quickExport = useCallback(
    (appId: number) => openExportWizard([appId]),
    [openExportWizard],
  );

  const exitBatchMode = useCallback(() => {
    setBatchMode(false);
    setCheckedIds(new Set());
  }, []);

  const buildItemProps = (item: LibraryItem): LibraryItemProps => ({
    item,
    selected: item.app_id === selectedAppId,
    batchMode,
    checked: checkedIds.has(item.app_id),
    onSelect: selectGame,
    onPrefetch: prefetchDetail,
    onToggleCheck: toggleChecked,
    onQuickUpdate: quickUpdate,
    onQuickExport: quickExport,
  });

  const inspectorOffset =
    !useInspectorDrawer && inspectorOpen && selectedAppId !== null ? 380 : 0;

  return (
    <PageFrame
      icon={IconBooks}
      color="brand"
      title={t.navLibrary}
      scrollRef={scrollRef}
      viewportProps={{ tabIndex: 0, role: "group", "aria-label": t.navLibrary }}
      badge={
        <Row>
          <M.Badge variant="outline" color="brand" aria-live="polite">
            {visibleGames.length} {t.libCountSuffix}
          </M.Badge>
          {isFetching && library.length > 0 && (
            <M.Loader size="xs" color="brand" />
          )}
        </Row>
      }
      actions={
        library.length > 0 && (
          <ActionButton
            size="sm"
            variant={batchMode ? "filled" : "default"}
            icon={IconChecklist}
            onClick={() => (batchMode ? exitBatchMode() : setBatchMode(true))}
          >
            {batchMode ? t.libBatchExit : t.libBatchMode}
          </ActionButton>
        )
      }
      top={
        <LibraryToolbar
          searchInputRef={searchInputRef}
          query={query}
          onQueryChange={setQuery}
          filterBy={filterBy}
          onFilterChange={setFilterBy}
          sortBy={sortBy}
          onSortChange={setSortBy}
          viewMode={viewMode}
          onViewModeChange={setViewMode}
        />
      }
      footer={
        <BatchActionBar
          opened={batchMode}
          displayedCount={batchMode ? checkedIds.size : lastBatchCount}
          checkedIds={checkedIds}
          library={library}
          visibleGames={visibleGames}
          isCompact={isCompact}
          inspectorOffset={inspectorOffset}
          isUpdating={batchInstall.isPending}
          isUninstalling={batchUninstall.isPending}
          onSelectAll={setCheckedIds}
          onBatchUpdate={(items) =>
            batchInstall.mutate({ action: "update", items })
          }
          onBatchExport={(ids) => openExportWizard(ids)}
          onBatchUninstall={(ids) =>
            batchUninstall.mutate(ids, { onSuccess: exitBatchMode })
          }
          onExit={exitBatchMode}
        />
      }
    >
      <LibraryContent
        isLoading={isLoading}
        hasLibrary={library.length > 0}
        visibleGames={visibleGames}
        viewMode={viewMode}
        batchMode={batchMode}
        hasActiveFilters={Boolean(query.trim() || filterBy !== "all")}
        shouldVirtualize={shouldVirtualize}
        columns={columns}
        rows={rows}
        estimatedRowHeight={estimatedRowHeight}
        scrollRef={scrollRef}
        revealRef={revealRef}
        buildItemProps={buildItemProps}
        onGoDiscover={() => setActivePage("discover")}
        onOpenImport={() => openImportWizard()}
        onResetFilters={() => {
          setQuery("");
          setFilterBy("all");
        }}
      />
    </PageFrame>
  );
}
