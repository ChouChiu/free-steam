import type { LibraryItem } from "@shared/types/index.ts";
import { useVirtualizer } from "@tanstack/react-virtual";
import type { CSSProperties, RefObject } from "react";
import { GameListRow } from "./GameListRow";
import classes from "./LibraryPage.module.css";

export function VirtualizedLibraryList({
  scrollRef,
  items,
  selectedAppId,
  batchMode,
  checkedSet,
  onSelect,
  onPrefetch,
  onToggleCheck,
  onQuickUpdate,
  onQuickExport,
}: {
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
}) {
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 74,
    paddingStart: 6,
    paddingEnd: batchMode ? 88 : 24,
    overscan: 2,
  });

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
        const item = items[vRow.index];
        if (!item) return null;
        return (
          <div
            key={item.app_id}
            data-index={vRow.index}
            ref={virtualizer.measureElement}
            className={classes.virtualRow}
            style={
              {
                "--v-row-start": `${vRow.start}px`,
              } as CSSProperties
            }
          >
            <GameListRow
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
          </div>
        );
      })}
    </div>
  );
}
