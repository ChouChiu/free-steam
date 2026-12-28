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
        color="blue"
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
        color="blue"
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
        paddingStart={6}
        paddingEnd={batchMode ? 88 : 24}
        mb="var(--mantine-spacing-lg)"
        rowPaddingInline="2px"
        rowPaddingBottom="var(--mantine-spacing-sm)"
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
      estimateSize={74}
      overscan={2}
      paddingStart={6}
      paddingEnd={batchMode ? 88 : 24}
      measure
      mb="var(--mantine-spacing-lg)"
      rowPaddingInline="2px"
      rowPaddingBottom="var(--mantine-spacing-sm)"
      getKey={gameKey}
      renderItem={(item) => <GameRow {...buildItemProps(item)} />}
    />
  );
}
