import { usePrefetchGameDetail } from "@features/discover/renderer";
import { useInspectorStore } from "@features/inspector/renderer";
import { usePackagesStore } from "@features/packages/renderer";
import { useShellStore } from "@features/shell/renderer";
import {
  useBatchInstallGamesMutation,
  useInstallGameMutation,
} from "@features/tasks/renderer";
import * as M from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import {
  ActionButton,
  CoverCardSkeletonGrid,
  EmptyState,
  PageFrame,
  Row,
  Split,
  VirtualList,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { LibraryItem } from "@shared/types/index.ts";
import {
  IconBooks,
  IconChecklist,
  IconCompass,
  IconFileImport,
  IconPackageOff,
  IconRotate2,
  IconSearch,
} from "@tabler/icons-react";
import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { filterAndSortLibrary } from "../shared/libraryFilters";
import {
  useBatchUninstallGamesMutation,
  useLibraryQuery,
  useLibraryStore,
} from ".";
import { GameCard, GameRow, type LibraryItemProps } from "./GameItems";
import { BatchActionBar, LibraryToolbar } from "./LibraryControls";
import classes from "./LibraryPage.module.css";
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

  const { inspectorOpen, selectedAppId, selectGame } = useInspectorStore();
  const prefetchDetail = usePrefetchGameDetail();
  const setActivePage = useShellStore((state) => state.setActivePage);
  const { openImportWizard, openExportWizard } = usePackagesStore();
  const { viewMode, setViewMode, sortBy, setSortBy, filterBy, setFilterBy } =
    useLibraryStore();

  const scrollRef = useRef<HTMLDivElement | null>(null);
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

  useLibraryKeyboardNav(visibleGames, selectedAppId, selectGame);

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
      color="blue"
      title={t.navLibrary}
      scrollRef={scrollRef}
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
      {isLoading && !library.length ? (
        viewMode === "grid" ? (
          <CoverCardSkeletonGrid count={8} />
        ) : (
          <M.Stack gap="xs" pb="md" aria-hidden="true">
            {[0, 1, 2, 3, 4, 5].map((index) => (
              <M.Paper key={index} withBorder p="xs">
                <Split gap="sm">
                  <Row gap="sm" flex={1}>
                    <M.Skeleton h={40} w={86} radius={4} />
                    <M.Stack gap={6} flex={1}>
                      <M.Skeleton h={14} w="45%" />
                      <M.Skeleton h={10} w="25%" />
                    </M.Stack>
                  </Row>
                  <M.Skeleton h={18} w={96} />
                </Split>
              </M.Paper>
            ))}
          </M.Stack>
        )
      ) : !library.length ? (
        <EmptyState
          icon={IconPackageOff}
          color="blue"
          title={t.libEmptyTitle}
          description={t.libEmptyDesc}
          actions={
            <>
              <ActionButton
                icon={IconCompass}
                onClick={() => setActivePage("discover")}
              >
                {t.libGoDiscover}
              </ActionButton>
              <ActionButton
                secondary
                icon={IconFileImport}
                onClick={() => openImportWizard()}
              >
                {t.actionImport}
              </ActionButton>
            </>
          }
        />
      ) : !visibleGames.length ? (
        <EmptyState
          icon={IconSearch}
          color="blue"
          title={t.libNoMatch}
          actions={
            (query.trim() || filterBy !== "all") && (
              <ActionButton
                secondary
                icon={IconRotate2}
                onClick={() => {
                  setQuery("");
                  setFilterBy("all");
                }}
              >
                {t.libResetFilters}
              </ActionButton>
            )
          }
        />
      ) : viewMode === "grid" ? (
        !shouldVirtualize ? (
          <M.SimpleGrid
            cols={{ base: 1, xs: 2, md: 3, lg: 4 }}
            spacing="sm"
            px={2}
            pt={6}
            pb={batchMode ? 88 : "md"}
          >
            {visibleGames.map((item) => (
              <GameCard key={item.app_id} {...buildItemProps(item)} />
            ))}
          </M.SimpleGrid>
        ) : (
          <VirtualList
            key={`g-${columns}-${estimatedRowHeight}`}
            items={rows}
            scrollRef={scrollRef}
            estimateSize={estimatedRowHeight}
            overscan={2}
            paddingStart={6}
            paddingEnd={batchMode ? 88 : 24}
            mb="var(--mantine-spacing-lg)"
            rowPaddingInline="2px"
            rowPaddingBottom="var(--mantine-spacing-sm)"
            getKey={(_, rowIndex) => rowIndex}
            renderItem={(rowItems) => (
              <div
                className={classes.virtualGridRow}
                style={{ "--lib-cols": columns } as CSSProperties}
              >
                {rowItems.map((item) => (
                  <GameCard key={item.app_id} {...buildItemProps(item)} />
                ))}
              </div>
            )}
          />
        )
      ) : (
        <VirtualList
          items={visibleGames}
          scrollRef={scrollRef}
          estimateSize={74}
          overscan={2}
          paddingStart={6}
          paddingEnd={batchMode ? 88 : 24}
          measure
          mb="var(--mantine-spacing-lg)"
          rowPaddingInline="2px"
          rowPaddingBottom="var(--mantine-spacing-sm)"
          getKey={(item) => item.app_id}
          renderItem={(item) => <GameRow {...buildItemProps(item)} />}
        />
      )}
    </PageFrame>
  );
}
