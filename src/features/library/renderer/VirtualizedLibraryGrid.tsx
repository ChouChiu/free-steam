import { SimpleGrid } from "@mantine/core";
import type { LibraryItem } from "@shared/types/index.ts";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  type CSSProperties,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { GameCard } from "./GameCard";
import classes from "./LibraryPage.module.css";

const VIRTUALIZE_THRESHOLD = 48;

function computeColumns(width: number): number {
  if (width >= 1040) return 4;
  if (width >= 760) return 3;
  if (width >= 480) return 2;
  return 1;
}

function estimateRowHeight(containerWidth: number, cols: number): number {
  const gap = 12;
  const innerWidth = Math.max(160, containerWidth - 4);
  const colWidth = Math.max(160, (innerWidth - gap * (cols - 1)) / cols);
  // Cover (460:215) + Card padding/border (26) + mt="sm" (12) + title (22) + gap (6) + meta row (22) + row gap (16)
  return Math.round(colWidth * (215 / 460) + 104);
}

interface GridProps {
  scrollRef: RefObject<HTMLDivElement | null>;
  items: LibraryItem[];
  selectedAppId: number | null;
  batchMode: boolean;
  checkedSet: Set<number>;
  onSelect: (appId: number) => void;
  onPrefetch?: (appId: number) => void;
  onToggleCheck: (appId: number) => void;
  onQuickUpdate: (item: LibraryItem) => void;
  onQuickExport: (appId: number) => void;
}

function VirtualizedGridRows({
  scrollRef,
  items,
  cols,
  containerWidth,
  selectedAppId,
  batchMode,
  checkedSet,
  onSelect,
  onPrefetch,
  onToggleCheck,
  onQuickUpdate,
  onQuickExport,
}: GridProps & { cols: number; containerWidth: number }) {
  const rowCount = Math.ceil(items.length / cols);
  const estimateSize = useCallback(
    () => estimateRowHeight(containerWidth, cols),
    [containerWidth, cols],
  );

  const virtualizer = useVirtualizer({
    count: rowCount,
    getScrollElement: () => scrollRef.current,
    estimateSize,
    paddingStart: 6,
    paddingEnd: batchMode ? 88 : 24,
    overscan: 2,
  });

  const prevLayoutRef = useRef({ containerWidth, cols });
  useEffect(() => {
    const prev = prevLayoutRef.current;
    if (prev.containerWidth !== containerWidth || prev.cols !== cols) {
      prevLayoutRef.current = { containerWidth, cols };
      virtualizer.measure();
    }
  }, [virtualizer, containerWidth, cols]);

  return (
    <div
      className={classes.virtualContainer}
      style={
        {
          "--v-total-height": `${virtualizer.getTotalSize()}px`,
        } as CSSProperties
      }
    >
      {virtualizer.getVirtualItems().map((vRow) => {
        const startIdx = vRow.index * cols;
        const rowItems = items.slice(startIdx, startIdx + cols);
        return (
          <div
            key={vRow.key}
            className={classes.virtualRow}
            style={
              {
                "--v-row-start": `${vRow.start}px`,
              } as CSSProperties
            }
          >
            <div
              className={classes.gridRow}
              style={{ "--grid-cols": String(cols) } as CSSProperties}
            >
              {rowItems.map((item) => (
                <GameCard
                  key={item.app_id}
                  item={item}
                  selected={item.app_id === selectedAppId}
                  batchMode={batchMode}
                  checked={checkedSet.has(item.app_id)}
                  onSelect={onSelect}
                  onPrefetch={onPrefetch}
                  onToggleCheck={onToggleCheck}
                  onQuickUpdate={onQuickUpdate}
                  onQuickExport={onQuickExport}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function VirtualizedLibraryGrid(props: GridProps) {
  const { scrollRef, items, batchMode } = props;
  const [containerWidth, setContainerWidth] = useState(960);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let rafId = 0;
    const update = () => {
      rafId = 0;
      if (el.clientWidth > 0) setContainerWidth(el.clientWidth);
    };
    const schedule = () => {
      if (rafId !== 0) return;
      rafId = requestAnimationFrame(update);
    };
    update();
    const ro = new ResizeObserver(schedule);
    ro.observe(el);
    return () => {
      if (rafId !== 0) cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [scrollRef]);

  if (items.length <= VIRTUALIZE_THRESHOLD) {
    return (
      <SimpleGrid
        cols={{ base: 1, xs: 2, md: 3, lg: 4 }}
        spacing="sm"
        px={2}
        pt={6}
        pb={batchMode ? 88 : "md"}
      >
        {items.map((item) => (
          <GameCard
            key={item.app_id}
            item={item}
            selected={item.app_id === props.selectedAppId}
            batchMode={batchMode}
            checked={props.checkedSet.has(item.app_id)}
            onSelect={props.onSelect}
            onPrefetch={props.onPrefetch}
            onToggleCheck={props.onToggleCheck}
            onQuickUpdate={props.onQuickUpdate}
            onQuickExport={props.onQuickExport}
          />
        ))}
      </SimpleGrid>
    );
  }

  const cols = computeColumns(containerWidth);
  return (
    <VirtualizedGridRows
      {...props}
      cols={cols}
      containerWidth={containerWidth}
    />
  );
}
