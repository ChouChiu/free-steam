import type { LibraryItem } from "@shared/types/index.ts";
import { type RefObject, useEffect, useMemo, useRef, useState } from "react";

const VIRTUAL_GRID_THRESHOLD = 24;

export function useVirtualizedGridLayout(
  scrollRef: RefObject<HTMLDivElement | null>,
  items: LibraryItem[],
  enabled: boolean,
) {
  const [gridWidth, setGridWidth] = useState(960);
  const shouldVirtualize = enabled && items.length > VIRTUAL_GRID_THRESHOLD;

  useEffect(() => {
    const element = scrollRef.current;
    if (!element || !shouldVirtualize) return;
    let rafId = 0;
    const syncWidth = () => {
      rafId = 0;
      if (element.clientWidth > 0) setGridWidth(element.clientWidth);
    };
    syncWidth();
    const observer = new ResizeObserver(() => {
      if (!rafId) rafId = requestAnimationFrame(syncWidth);
    });
    observer.observe(element);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [scrollRef, shouldVirtualize]);

  const columns =
    gridWidth >= 1040 ? 4 : gridWidth >= 760 ? 3 : gridWidth >= 480 ? 2 : 1;

  const rows = useMemo(() => {
    if (!shouldVirtualize) return [];
    const grouped: LibraryItem[][] = [];
    for (let i = 0; i < items.length; i += columns) {
      grouped.push(items.slice(i, i + columns));
    }
    return grouped;
  }, [columns, items, shouldVirtualize]);

  const estimatedRowHeight = Math.round(
    Math.max(
      160,
      (Math.max(160, gridWidth - 4) - 12 * (columns - 1)) / columns,
    ) *
      (215 / 460) +
      104,
  );

  return { shouldVirtualize, columns, rows, estimatedRowHeight };
}

export function useLibraryKeyboardNav(
  items: LibraryItem[],
  selectedAppId: number | null,
  onSelect: (appId: number) => void,
): void {
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const selectedIdRef = useRef(selectedAppId);
  selectedIdRef.current = selectedAppId;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      const list = itemsRef.current;
      const target = event.target as HTMLElement | null;
      if (
        !list.length ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.isContentEditable
      ) {
        return;
      }

      const delta =
        event.key === "ArrowRight" || event.key === "ArrowDown"
          ? 1
          : event.key === "ArrowLeft" || event.key === "ArrowUp"
            ? -1
            : 0;
      if (!delta) return;

      const currentId = selectedIdRef.current;
      const currentIndex =
        currentId !== null
          ? list.findIndex((item) => item.app_id === currentId)
          : -1;
      const nextIndex =
        currentIndex === -1
          ? 0
          : Math.max(0, Math.min(list.length - 1, currentIndex + delta));
      const nextItem = list[nextIndex];
      if (nextItem && nextItem.app_id !== currentId) {
        event.preventDefault();
        onSelect(nextItem.app_id);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onSelect]);
}
