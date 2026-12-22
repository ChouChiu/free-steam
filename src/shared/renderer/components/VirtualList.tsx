import { useVirtualizer } from "@tanstack/react-virtual";
import type { CSSProperties, ReactNode, RefObject } from "react";
import classes from "./VirtualList.module.css";

export function VirtualList<T>({
  items,
  scrollRef,
  estimateSize,
  overscan = 4,
  paddingStart = 0,
  paddingEnd = 0,
  measure = false,
  rowPaddingInline,
  rowPaddingBottom,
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
  rowPaddingInline?: string;
  rowPaddingBottom?: string;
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
      className={classes.list}
      style={
        {
          "--vl-total-h": `${virtualizer.getTotalSize()}px`,
          "--vl-mb": mb ?? "0px",
        } as CSSProperties
      }
    >
      {virtualizer.getVirtualItems().map((virtualRow) => {
        const item = items[virtualRow.index];
        if (item === undefined) return null;
        return (
          <div
            key={getKey(item, virtualRow.index)}
            data-index={measure ? virtualRow.index : undefined}
            ref={measure ? virtualizer.measureElement : undefined}
            className={classes.row}
            style={
              {
                "--vl-row-y": `${virtualRow.start}px`,
                "--vl-row-h": measure ? "auto" : `${virtualRow.size}px`,
                "--vl-row-px": rowPaddingInline ?? "0px",
                "--vl-row-pb": rowPaddingBottom ?? "0px",
              } as CSSProperties
            }
          >
            {renderItem(item, virtualRow.index)}
          </div>
        );
      })}
    </div>
  );
}
