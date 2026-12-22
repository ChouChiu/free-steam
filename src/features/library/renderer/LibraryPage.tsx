import { usePrefetchGameDetail } from "@features/discover/renderer";
import { useInspectorStore } from "@features/inspector/renderer";
import { usePackagesStore } from "@features/packages/renderer";
import { useShellStore } from "@features/shell/renderer";
import {
  useBatchInstallGamesMutation,
  useInstallGameMutation,
} from "@features/tasks/renderer";
import {
  ActionBar,
  Badge,
  Button,
  Card,
  CloseButton,
  Group,
  Loader,
  Paper,
  SegmentedControl,
  Select,
  SimpleGrid,
  Skeleton,
  Stack,
  Text,
  TextInput,
  Tooltip,
  VisuallyHidden,
} from "@mantine/core";
import { useMediaQuery } from "@mantine/hooks";
import { modals } from "@mantine/modals";
import { EmptyState } from "@shared/renderer/components/EmptyState";
import { PageHeader } from "@shared/renderer/components/PageHeader";
import { SmoothScrollArea } from "@shared/renderer/components/SmoothScrollArea";
import { useI18n } from "@shared/renderer/i18n";
import { iconColor } from "@shared/renderer/lib/categoryColors";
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
import classes from "./LibraryPage.module.css";
import { useBatchUninstallGamesMutation, useLibraryQuery } from "./queries";
import {
  type LibraryFilterKey,
  type LibrarySortKey,
  type LibraryViewMode,
  useLibraryStore,
} from "./store";
import { VirtualizedLibraryGrid } from "./VirtualizedLibraryGrid";
import { VirtualizedLibraryList } from "./VirtualizedLibraryList";

function LibrarySkeleton({ viewMode }: { viewMode: LibraryViewMode }) {
  if (viewMode === "list") {
    return (
      <Stack gap="xs" pb="md" aria-hidden="true">
        {Array.from({ length: 6 }).map((_, idx) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders
          <Paper key={idx} withBorder p="xs">
            <Group justify="space-between" wrap="nowrap" gap="sm">
              <Group wrap="nowrap" gap="sm" flex={1}>
                <Skeleton h={40} w={86} radius={4} />
                <Stack gap={6} flex={1}>
                  <Skeleton h={14} w="45%" />
                  <Skeleton h={10} w="25%" />
                </Stack>
              </Group>
              <Skeleton h={18} w={96} />
            </Group>
          </Paper>
        ))}
      </Stack>
    );
  }

  return (
    <SimpleGrid
      cols={{ base: 1, xs: 2, md: 3, lg: 4 }}
      spacing="sm"
      pb="md"
      aria-hidden="true"
    >
      {Array.from({ length: 8 }).map((_, idx) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static skeleton placeholders
        <Card key={idx} p="sm" withBorder>
          <Card.Section>
            <Skeleton w="100%" className={classes.coverSkeleton} radius={0} />
          </Card.Section>
          <Stack gap={8} mt="sm">
            <Skeleton h={14} w="75%" />
            <Group justify="space-between">
              <Skeleton h={10} w={54} />
              <Skeleton h={16} w={42} />
            </Group>
          </Stack>
        </Card>
      ))}
    </SimpleGrid>
  );
}

export function LibraryPage({
  searchInputRef,
}: {
  searchInputRef: RefObject<HTMLInputElement | null>;
}) {
  const t = useI18n();
  const isCompact = useMediaQuery("(max-width: 48em)") ?? false;
  const { data: libraryItems = [], isLoading, isFetching } = useLibraryQuery();
  const installGame = useInstallGameMutation();
  const batchInstall = useBatchInstallGamesMutation();
  const batchUninstall = useBatchUninstallGamesMutation();

  const isInspectorDrawer = useMediaQuery("(max-width: 68em)") ?? false;
  const inspectorOpen = useInspectorStore((s) => s.inspectorOpen);
  const selectedAppId = useInspectorStore((s) => s.selectedAppId);
  const showDesktopAside =
    !isInspectorDrawer && inspectorOpen && selectedAppId !== null;
  const selectGame = useInspectorStore((s) => s.selectGame);
  const prefetchDetail = usePrefetchGameDetail();
  const setActivePage = useShellStore((s) => s.setActivePage);
  const openImportWizard = usePackagesStore((s) => s.openImportWizard);
  const openExportWizard = usePackagesStore((s) => s.openExportWizard);

  const viewMode = useLibraryStore((s) => s.viewMode);
  const setViewMode = useLibraryStore((s) => s.setViewMode);
  const sortBy = useLibraryStore((s) => s.sortBy);
  const setSortBy = useLibraryStore((s) => s.setSortBy);
  const filterBy = useLibraryStore((s) => s.filterBy);
  const setFilterBy = useLibraryStore((s) => s.setFilterBy);

  const scrollViewportRef = useRef<HTMLDivElement | null>(null);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [batchMode, setBatchMode] = useState(false);
  const [checkedSet, setCheckedSet] = useState<Set<number>>(() => new Set());

  const visibleItems = useMemo(
    () =>
      filterAndSortLibrary(libraryItems, {
        query: deferredQuery,
        filterBy,
        sortBy,
      }),
    [deferredQuery, filterBy, libraryItems, sortBy],
  );

  const hasFilters = query.trim().length > 0 || filterBy !== "all";
  const [lastCheckedCount, setLastCheckedCount] = useState(0);
  useEffect(() => {
    if (batchMode) {
      setLastCheckedCount(checkedSet.size);
    }
  }, [batchMode, checkedSet.size]);
  const displayedCheckedCount = batchMode ? checkedSet.size : lastCheckedCount;

  const handleSelectGame = useCallback(
    (appId: number) => selectGame(appId),
    [selectGame],
  );

  const handleToggleCheck = useCallback((appId: number) => {
    setCheckedSet((prev) => {
      const next = new Set(prev);
      if (next.has(appId)) next.delete(appId);
      else next.add(appId);
      return next;
    });
  }, []);

  const visibleItemsRef = useRef(visibleItems);
  visibleItemsRef.current = visibleItems;
  const selectedAppIdRef = useRef(selectedAppId);
  selectedAppIdRef.current = selectedAppId;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const items = visibleItemsRef.current;
      if (items.length === 0) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (
        e.key !== "ArrowRight" &&
        e.key !== "ArrowLeft" &&
        e.key !== "ArrowDown" &&
        e.key !== "ArrowUp"
      ) {
        return;
      }
      const delta = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
      const curSelected = selectedAppIdRef.current;
      const curIdx =
        curSelected !== null
          ? items.findIndex((i) => i.app_id === curSelected)
          : -1;
      const nextIdx =
        curIdx === -1
          ? 0
          : Math.max(0, Math.min(items.length - 1, curIdx + delta));
      const next = items[nextIdx];
      if (next && next.app_id !== curSelected) {
        e.preventDefault();
        selectGame(next.app_id);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selectGame]);

  const installMutate = installGame.mutate;
  const handleQuickUpdate = useCallback(
    (item: LibraryItem) => {
      installMutate({
        appId: item.app_id,
        gameName: item.name,
        action: "update",
        preferredSourceId: item.source_id || null,
        dlcIds: item.installed_dlc_ids,
      });
    },
    [installMutate],
  );

  const handleQuickExport = useCallback(
    (appId: number) => openExportWizard([appId]),
    [openExportWizard],
  );

  const exitBatchMode = useCallback(() => {
    setBatchMode(false);
    setCheckedSet(new Set());
  }, []);

  const handleBatchUpdate = () => {
    const selected = libraryItems.filter((i) => checkedSet.has(i.app_id));
    if (selected.length === 0) return;
    batchInstall.mutate({
      action: "update",
      items: selected.map((i) => ({
        app_id: i.app_id,
        game_name: i.name,
        preferred_source_id: i.source_id || null,
        dlc_ids: i.installed_dlc_ids,
      })),
    });
    exitBatchMode();
  };

  const handleBatchUninstall = () => {
    if (checkedSet.size === 0) return;
    const targets = Array.from(checkedSet);
    modals.openConfirmModal({
      title: `${t.libBatchUninstallTitle} (${targets.length})`,
      children: <Text size="sm">{t.libBatchUninstallBody}</Text>,
      labels: { confirm: t.inspConfirmRemove, cancel: t.inspCancel },
      confirmProps: { color: "red" },
      onConfirm: () => {
        batchUninstall.mutate(targets, { onSuccess: exitBatchMode });
      },
    });
  };

  return (
    <Stack h="100%" gap="md" pt="md" px="md" pb={0}>
      <PageHeader
        icon={<IconBooks size={18} color={iconColor("blue")} />}
        color="blue"
        title={t.navLibrary}
        subtitle={t.libSubtitle}
        badge={
          <Group gap="xs" wrap="nowrap">
            <Badge variant="outline" color="brand" aria-live="polite">
              {visibleItems.length} {t.libCountSuffix}
            </Badge>
            {isFetching && libraryItems.length > 0 ? (
              <Loader size="xs" color="brand" />
            ) : null}
          </Group>
        }
        actions={
          libraryItems.length > 0 ? (
            <Button
              size="sm"
              variant={batchMode ? "filled" : "default"}
              leftSection={<IconChecklist size={15} aria-hidden="true" />}
              onClick={() => (batchMode ? exitBatchMode() : setBatchMode(true))}
            >
              {batchMode ? t.libBatchExit : t.libBatchMode}
            </Button>
          ) : null
        }
      />

      <div className={classes.toolbar}>
        <TextInput
          ref={searchInputRef}
          className={classes.searchInput}
          value={query}
          onChange={(e) => setQuery(e.currentTarget.value)}
          placeholder={t.libSearchPlaceholder}
          aria-label={t.libSearchPlaceholder}
          leftSection={<IconSearch size={16} aria-hidden="true" />}
          rightSection={
            query ? (
              <CloseButton
                size="sm"
                aria-label={t.ariaClearSearch}
                onClick={() => setQuery("")}
              />
            ) : null
          }
        />
        <div className={classes.toolbarControls}>
          <SegmentedControl
            size="sm"
            aria-label={t.ariaLibraryFilter}
            value={filterBy}
            onChange={(v) => setFilterBy(v as LibraryFilterKey)}
            data={[
              { label: t.libFilterAll, value: "all" },
              { label: t.libFilterWithDlc, value: "with_dlc" },
            ]}
          />
          <Select
            w={128}
            aria-label={t.ariaLibrarySort}
            value={sortBy}
            onChange={(v) => setSortBy((v as LibrarySortKey) ?? "name")}
            data={[
              { label: t.libSortName, value: "name" },
              { label: t.libSortAppId, value: "appid" },
              { label: t.libSortDlc, value: "dlc" },
            ]}
          />
          <SegmentedControl
            size="sm"
            aria-label={t.ariaLibraryView}
            value={viewMode}
            onChange={(v) => setViewMode(v as LibraryViewMode)}
            data={[
              {
                value: "grid",
                label: (
                  <Tooltip label={t.libViewGrid}>
                    <Group gap={4} wrap="nowrap">
                      <IconLayoutGrid size={15} aria-hidden="true" />
                      <VisuallyHidden>{t.libViewGrid}</VisuallyHidden>
                    </Group>
                  </Tooltip>
                ),
              },
              {
                value: "list",
                label: (
                  <Tooltip label={t.libViewList}>
                    <Group gap={4} wrap="nowrap">
                      <IconList size={15} aria-hidden="true" />
                      <VisuallyHidden>{t.libViewList}</VisuallyHidden>
                    </Group>
                  </Tooltip>
                ),
              },
            ]}
          />
        </div>
      </div>

      <SmoothScrollArea viewportRef={scrollViewportRef} flex={1} mih={0}>
        {isLoading && libraryItems.length === 0 ? (
          <LibrarySkeleton viewMode={viewMode} />
        ) : libraryItems.length === 0 ? (
          <EmptyState
            icon={<IconPackageOff size={26} color={iconColor("blue")} />}
            title={t.libEmptyTitle}
            description={t.libEmptyDesc}
            actions={
              <>
                <Button
                  leftSection={<IconCompass size={16} aria-hidden="true" />}
                  onClick={() => setActivePage("discover")}
                >
                  {t.libGoDiscover}
                </Button>
                <Button
                  variant="default"
                  leftSection={<IconFileImport size={16} aria-hidden="true" />}
                  onClick={() => openImportWizard()}
                >
                  {t.actionImport}
                </Button>
              </>
            }
          />
        ) : visibleItems.length === 0 ? (
          <EmptyState
            icon={<IconSearch size={24} color={iconColor("blue")} />}
            title={t.libNoMatch}
            actions={
              hasFilters ? (
                <Button
                  variant="default"
                  leftSection={<IconRotate2 size={15} aria-hidden="true" />}
                  onClick={() => {
                    setQuery("");
                    setFilterBy("all");
                  }}
                >
                  {t.libResetFilters}
                </Button>
              ) : null
            }
          />
        ) : viewMode === "grid" ? (
          <VirtualizedLibraryGrid
            scrollRef={scrollViewportRef}
            items={visibleItems}
            selectedAppId={selectedAppId}
            batchMode={batchMode}
            checkedSet={checkedSet}
            onSelect={handleSelectGame}
            onPrefetch={prefetchDetail}
            onToggleCheck={handleToggleCheck}
            onQuickUpdate={handleQuickUpdate}
            onQuickExport={handleQuickExport}
          />
        ) : (
          <VirtualizedLibraryList
            scrollRef={scrollViewportRef}
            items={visibleItems}
            selectedAppId={selectedAppId}
            batchMode={batchMode}
            checkedSet={checkedSet}
            onSelect={handleSelectGame}
            onPrefetch={prefetchDetail}
            onToggleCheck={handleToggleCheck}
            onQuickUpdate={handleQuickUpdate}
            onQuickExport={handleQuickExport}
          />
        )}
      </SmoothScrollArea>

      <ActionBar
        opened={batchMode}
        onClose={exitBatchMode}
        closeOnEscape
        shadow="md"
        position={{
          bottom: 52,
          left: isCompact ? 0 : 244,
          right: showDesktopAside ? 380 : 0,
        }}
        aria-label={t.libBatchMode}
        announcement={`${displayedCheckedCount} ${t.libBatchSelected}`}
      >
        <Text size="sm" fw={500} className={classes.actionBarText}>
          {displayedCheckedCount} {t.libBatchSelected}
        </Text>
        <Button
          size="compact-sm"
          variant="default"
          onClick={() =>
            setCheckedSet(new Set(visibleItems.map((i) => i.app_id)))
          }
        >
          {t.libBatchSelectAll}
        </Button>
        <ActionBar.Divider />
        <Button
          size="compact-sm"
          variant="default"
          disabled={checkedSet.size === 0}
          loading={batchInstall.isPending}
          leftSection={<IconRefresh size={14} aria-hidden="true" />}
          onClick={handleBatchUpdate}
        >
          {t.libBatchUpdate}
        </Button>
        <Button
          size="compact-sm"
          variant="default"
          disabled={checkedSet.size === 0}
          leftSection={<IconFileZip size={14} aria-hidden="true" />}
          onClick={() => openExportWizard(Array.from(checkedSet))}
        >
          {t.libBatchExport}
        </Button>
        <Button
          size="compact-sm"
          variant="default"
          c="red"
          disabled={checkedSet.size === 0}
          loading={batchUninstall.isPending}
          leftSection={<IconTrash size={14} aria-hidden="true" />}
          onClick={handleBatchUninstall}
        >
          {t.libBatchUninstall}
        </Button>
        <ActionBar.CloseButton aria-label={t.libBatchExit} />
      </ActionBar>
    </Stack>
  );
}
