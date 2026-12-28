import * as M from "@mantine/core";
import {
  ActionButton,
  CoverCardSkeletonGrid,
  EmptyState,
  Row,
  Split,
  VirtualList,
} from "@shared/renderer/components/ui";
import { useI18n } from "@shared/renderer/i18n";
import type { LibraryItem } from "@shared/types/index.ts";
import {
  IconCompass,
  IconFileImport,
  IconPackageOff,
  IconRotate2,
  IconSearch,
} from "@tabler/icons-react";
import type { CSSProperties, RefObject } from "react";
import { GameCard, GameRow, type LibraryItemProps } from "./GameItems";
import classes from "./LibraryPage.module.css";

const gameKey = (item: LibraryItem) => item.app_id;
const gridRowKey = (row: LibraryItem[]) => row.map(gameKey).join(":");

function LibraryListSkeleton() {
  return (
    <M.Stack gap={0} pb="md" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((index) => (
        <div key={index} className={classes.listRowSkeleton}>
          <Split gap="sm">
            <Row gap="sm" flex={1}>
              <M.Skeleton h={40} w={86} radius="xs" />
              <M.Stack gap={6} flex={1}>
                <M.Skeleton h={14} w="42%" />
                <M.Skeleton h={11} w="22%" />
              </M.Stack>
            </Row>
            <M.Skeleton h={18} w={120} />
          </Split>
        </div>
      ))}
    </M.Stack>
  );
}

export function LibraryContent({
  isLoading,
  hasLibrary,
  visibleGames,
  viewMode,
  batchMode,
  hasActiveFilters,
  shouldVirtualize,
  columns,
  rows,
  estimatedRowHeight,
  scrollRef,
  revealRef,
  buildItemProps,
  onGoDiscover,
  onOpenImport,
  onResetFilters,
}: {
  isLoading: boolean;
  hasLibrary: boolean;
  visibleGames: LibraryItem[];
  viewMode: "grid" | "list";
  batchMode: boolean;
  hasActiveFilters: boolean;
  shouldVirtualize: boolean;
  columns: number;
  rows: LibraryItem[][];
  estimatedRowHeight: number;
  scrollRef: RefObject<HTMLDivElement | null>;
  revealRef: RefObject<((index: number) => void) | null>;
  buildItemProps: (item: LibraryItem) => LibraryItemProps;
  onGoDiscover: () => void;
  onOpenImport: () => void;
  onResetFilters: () => void;
}) {
  const t = useI18n();

  if (isLoading && !hasLibrary) {
    return viewMode === "grid" ? (
      <CoverCardSkeletonGrid count={8} />
    ) : (
      <LibraryListSkeleton />
    );
  }

  if (!hasLibrary) {
    return (
      <EmptyState
        icon={IconPackageOff}
        title={t.libEmptyTitle}
        description={t.libEmptyDesc}
        actions={
          <>
            <ActionButton icon={IconCompass} onClick={onGoDiscover}>
              {t.libGoDiscover}
            </ActionButton>
            <ActionButton
              secondary
              icon={IconFileImport}
              onClick={onOpenImport}
            >
              {t.actionImport}
            </ActionButton>
          </>
        }
      />
    );
  }

  if (!visibleGames.length) {
    return (
      <EmptyState
        icon={IconSearch}
        title={t.libNoMatch}
        actions={
          hasActiveFilters && (
            <ActionButton secondary icon={IconRotate2} onClick={onResetFilters}>
              {t.libResetFilters}
            </ActionButton>
          )
        }
      />
    );
  }

  if (viewMode === "grid") {
    if (!shouldVirtualize) {
      return (
        <M.SimpleGrid
          type="container"
          cols={{ base: 1, "480px": 2, "760px": 3, "1040px": 4 }}
          spacing="md"
          pt={4}
          pb={batchMode ? 88 : "lg"}
        >
          {visibleGames.map((item) => (
            <GameCard key={item.app_id} {...buildItemProps(item)} />
          ))}
        </M.SimpleGrid>
      );
    }

    return (
      <VirtualList
        key="grid"
        items={rows}
        scrollRef={scrollRef}
        revealRef={revealRef}
        estimateSize={estimatedRowHeight}
        overscan={2}
        paddingStart={4}
        paddingEnd={batchMode ? 88 : 24}
        mb="var(--mantine-spacing-lg)"
        rowPaddingInline="2px"
        rowPaddingBottom="var(--mantine-spacing-md)"
        getKey={gridRowKey}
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
    );
  }

  return (
    <VirtualList
      key="list"
      items={visibleGames}
      scrollRef={scrollRef}
      revealRef={revealRef}
      estimateSize={60}
      overscan={4}
      paddingStart={0}
      paddingEnd={batchMode ? 88 : 24}
      measure
      mb="var(--mantine-spacing-lg)"
      rowPaddingInline="0px"
      rowPaddingBottom="0px"
      getKey={gameKey}
      renderItem={(item) => <GameRow {...buildItemProps(item)} />}
    />
  );
}
