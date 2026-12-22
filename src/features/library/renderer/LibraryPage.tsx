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
  AppIcon,
  CoverCardSkeletonGrid,
  EmptyState,
  PageFrame,
  Row,
  SearchInput,
  Split,
  VirtualList,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import { openConfirmModal } from "@shared/renderer/lib/query";
import type { LibraryItem } from "@shared/types/index.ts";
import {
  IconBooks,
  IconChecklist,
  IconCompass,
  IconFileImport,
  IconFileZip,
  IconLayoutGrid,
  IconList,
  IconPackageOff,
  IconRefresh,
  IconRotate2,
  IconSearch,
  IconTrash,
} from "@tabler/icons-react";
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
import {
  type LibraryFilterKey,
  type LibrarySortKey,
  type LibraryViewMode,
  useBatchUninstallGamesMutation,
  useLibraryQuery,
  useLibraryStore,
} from ".";
import { GameCard, GameRow, type LibraryItemProps } from "./GameItems";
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

  const displayedBatchCount = batchMode ? checkedIds.size : lastBatchCount;

  const renderViewOption = (
    value: LibraryViewMode,
    label: string,
    Icon: typeof IconLayoutGrid,
  ) => ({
    value,
    label: (
      <M.Tooltip label={label}>
        <Row gap={4}>
          <AppIcon icon={Icon} />
          <M.VisuallyHidden>{label}</M.VisuallyHidden>
        </Row>
      </M.Tooltip>
    ),
  });

  return (
    <PageFrame
      icon={IconBooks}
      color="blue"
      title={t.navLibrary}
      subtitle={t.libSubtitle}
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
        <M.Group gap="xs" align="center" wrap="wrap">
          <SearchInput
            inputRef={searchInputRef}
            value={query}
            onChange={setQuery}
            placeholder={t.libSearchPlaceholder}
            aria-label={t.libSearchPlaceholder}
            style={{ flex: "1 1 220px", minWidth: 180 }}
          />
          <M.Group gap="xs" align="center" wrap="wrap" className="no-shrink">
            <M.SegmentedControl
              size="sm"
              aria-label={t.ariaLibraryFilter}
              value={filterBy}
              onChange={(value) => setFilterBy(value as LibraryFilterKey)}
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
                setSortBy((value as LibrarySortKey) ?? "name")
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
              onChange={(value) => setViewMode(value as LibraryViewMode)}
              data={[
                renderViewOption("grid", t.libViewGrid, IconLayoutGrid),
                renderViewOption("list", t.libViewList, IconList),
              ]}
            />
          </M.Group>
        </M.Group>
      }
      footer={
        <M.ActionBar
          opened={batchMode}
          onClose={exitBatchMode}
          closeOnEscape
          shadow="md"
          position={{
            bottom: 52,
            left: isCompact ? 0 : 244,
            right:
              !useInspectorDrawer && inspectorOpen && selectedAppId !== null
                ? 380
                : 0,
          }}
          aria-label={t.libBatchMode}
          announcement={`${displayedBatchCount} ${t.libBatchSelected}`}
        >
          <M.Text size="sm" fw={500} style={{ whiteSpace: "nowrap" }}>
            {displayedBatchCount} {t.libBatchSelected}
          </M.Text>
          <ActionButton
            secondary
            size="compact-sm"
            onClick={() =>
              setCheckedIds(new Set(visibleGames.map((item) => item.app_id)))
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
            loading={batchInstall.isPending}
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
              batchInstall.mutate({ action: "update", items });
              exitBatchMode();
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
            onClick={() => openExportWizard([...checkedIds])}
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
            loading={batchUninstall.isPending}
            onClick={() => {
              const ids = [...checkedIds];
              if (!ids.length) return;
              openConfirmModal({
                title: `${t.libBatchUninstallTitle} (${ids.length})`,
                message: t.libBatchUninstallBody,
                confirmLabel: t.inspConfirmRemove,
                cancelLabel: t.inspCancel,
                confirmColor: "red",
                onConfirm: () =>
                  batchUninstall.mutate(ids, { onSuccess: exitBatchMode }),
              });
            }}
          >
            {t.libBatchUninstall}
          </ActionButton>
          <M.ActionBar.CloseButton aria-label={t.libBatchExit} />
        </M.ActionBar>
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
            rowStyle={{
              paddingInline: 2,
              paddingBottom: "var(--mantine-spacing-sm)",
            }}
            getKey={(_, rowIndex) => rowIndex}
            renderItem={(rowItems) => (
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                  gap: "var(--mantine-spacing-sm)",
                }}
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
          rowStyle={{
            paddingInline: 2,
            paddingBottom: "var(--mantine-spacing-sm)",
          }}
          getKey={(item) => item.app_id}
          renderItem={(item) => <GameRow {...buildItemProps(item)} />}
        />
      )}
    </PageFrame>
  );
}
