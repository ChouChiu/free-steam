import { useVirtualizer } from "@tanstack/react-virtual";
import type { CSSProperties, ReactNode, RefObject } from "react";

export function VirtualList<T>({
  items,
  scrollRef,
  estimateSize,
  overscan = 4,
  paddingStart = 0,
  paddingEnd = 0,
  measure = false,
  rowStyle,
  mb,
  getKey,
  renderItem,
}: {
  items: T[];
  scrollRef: RefObject<HTMLDivElement | null>;
  estimateSize: number;
  overscan?: number;
  paddingStart?: number;
  paddingEnd?: number;
  measure?: boolean;
  rowStyle?: CSSProperties;
  mb?: string;
  getKey: (item: T, index: number) => string | number;
  renderItem: (item: T, index: number) => ReactNode;
}) {
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimateSize,
    paddingStart,
    paddingEnd,
    overscan,
  });

  return (
    <div
      className="v-list"
      style={{ height: virtualizer.getTotalSize(), marginBottom: mb }}
    >
      {virtualizer.getVirtualItems().map((virtualRow) => {
        const item = items[virtualRow.index];
        if (item === undefined) return null;
        return (
          <div
            key={getKey(item, virtualRow.index)}
            data-index={measure ? virtualRow.index : undefined}
            ref={measure ? virtualizer.measureElement : undefined}
            className="v-row"
            style={{
              transform: `translate3d(0, ${virtualRow.start}px, 0)`,
              height: measure ? undefined : virtualRow.size,
              ...rowStyle,
            }}
          >
            {renderItem(item, virtualRow.index)}
          </div>
        );
      })}
    </div>
  );
}
