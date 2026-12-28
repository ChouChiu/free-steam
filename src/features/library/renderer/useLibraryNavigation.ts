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

export function useLibraryKeyboardNav({
  items,
  selectedAppId,
  onSelect,
  scrollRef,
  revealRef,
  columns,
  movesFocus,
  enabled,
}: {
  items: LibraryItem[];
  selectedAppId: number | null;
  onSelect: (appId: number) => void;
  scrollRef: RefObject<HTMLDivElement | null>;
  revealRef: RefObject<((index: number) => void) | null>;
  columns: number;
  movesFocus: boolean;
  enabled: boolean;
}): void {
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  useEffect(() => {
    if (!enabled) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      const viewport = scrollRef.current;
      const target = event.target;
      if (
        !viewport ||
        !items.length ||
        event.defaultPrevented ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        !(target instanceof HTMLElement) ||
        !viewport.contains(target) ||
        (target !== viewport && !target.closest("[data-library-item]")) ||
        document.querySelector("[data-mantine-overlay-opened]")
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

      const focusedId = target.closest<HTMLElement>("[data-library-item]")
        ?.dataset.libraryItem;
      const currentId =
        focusedId === undefined ? selectedAppId : Number(focusedId);
      const currentIndex =
        currentId !== null
          ? items.findIndex((item) => item.app_id === currentId)
          : -1;
      const nextIndex =
        currentIndex === -1
          ? 0
          : Math.max(0, Math.min(items.length - 1, currentIndex + delta));
      const nextItem = items[nextIndex];
      if (nextItem && nextItem.app_id !== currentId) {
        event.preventDefault();
        const focusNext = () => {
          if (!viewport.isConnected) return true;
          const button = viewport.querySelector<HTMLElement>(
            `[data-library-item="${nextItem.app_id}"]`,
          );
          if (!button) return false;
          const bounds = button.getBoundingClientRect();
          const view = viewport.getBoundingClientRect();
          if (bounds.top < view.top)
            viewport.scrollTop -= view.top - bounds.top;
          else if (bounds.bottom > view.bottom)
            viewport.scrollTop += bounds.bottom - view.bottom;
          if (
            movesFocus &&
            (viewport.contains(document.activeElement) ||
              document.activeElement === document.body)
          ) {
            button.focus({ preventScroll: true });
          }
          return true;
        };
        cancelAnimationFrame(frame.current);
        if (!focusNext()) {
          revealRef.current?.(Math.floor(nextIndex / columns));
          frame.current = requestAnimationFrame(() => {
            if (!focusNext()) frame.current = requestAnimationFrame(focusNext);
          });
        }
        onSelect(nextItem.app_id);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    columns,
    enabled,
    items,
    movesFocus,
    onSelect,
    revealRef,
    scrollRef,
    selectedAppId,
  ]);
}
