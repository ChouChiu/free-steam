import { useVirtualizer } from "@tanstack/react-virtual";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useImperativeHandle,
  useLayoutEffect,
  useRef,
} from "react";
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
  revealRef,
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
  revealRef?: RefObject<((index: number) => void) | null>;
}) {
  const getItemKey = useCallback(
    (index: number) => {
      const item = items[index];
      return item === undefined ? index : getKey(item, index);
    },
    [getKey, items],
  );
  const virtualizer = useVirtualizer({
    count: items.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => estimateSize,
    getItemKey,
    paddingStart,
    paddingEnd,
    overscan,
  });
  const previousEstimate = useRef(estimateSize);
  useLayoutEffect(() => {
    if (previousEstimate.current === estimateSize) return;
    previousEstimate.current = estimateSize;
    virtualizer.measure({ keepMeasured: true });
  }, [estimateSize, virtualizer]);
  useImperativeHandle(
    revealRef,
    () => (index) => {
      virtualizer.scrollToIndex(index, { align: "auto" });
    },
    [virtualizer],
  );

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
            key={virtualRow.key}
            data-index={measure ? virtualRow.index : undefined}
            ref={measure ? virtualizer.measureElement : undefined}
            className={classes.row}
            style={
              {
                "--vl-row-y": `${Math.round(virtualRow.start)}px`,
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
