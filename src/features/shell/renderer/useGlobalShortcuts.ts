import { useInspectorStore } from "@features/inspector/renderer";
import { useHotkeys } from "@mantine/hooks";
import { useRefreshAll } from "@shared/renderer/hooks/useRefreshAll";
import type { RefObject } from "react";
import { useShellStore } from "./store";

export function useGlobalShortcuts({
  librarySearchRef,
  discoverSearchRef,
}: {
  librarySearchRef: RefObject<HTMLInputElement | null>;
  discoverSearchRef: RefObject<HTMLInputElement | null>;
}) {
  const setActivePage = useShellStore((s) => s.setActivePage);
  const openSpotlight = useShellStore((s) => s.openSpotlight);
  const closeInspector = useInspectorStore((s) => s.closeInspector);
  const refreshAll = useRefreshAll();

  const focusSearch = () => {
    const page = useShellStore.getState().activePage;
    if (page === "discover") {
      discoverSearchRef.current?.focus();
    } else {
      setActivePage("library");
      setTimeout(() => librarySearchRef.current?.focus(), 0);
    }
  };

  useHotkeys(
    [
      ["mod+1", () => setActivePage("library")],
      ["mod+2", () => setActivePage("discover")],
      ["mod+3", () => setActivePage("tasks")],
      ["mod+4", () => setActivePage("sources")],
      ["mod+5", () => setActivePage("backends")],
      ["mod+6", () => setActivePage("settings")],
      ["mod+K", () => openSpotlight()],
      ["mod+F", focusSearch],
      ["mod+R", () => void refreshAll()],
    ],
    [],
  );

  useHotkeys([["Escape", () => closeInspector()]]);
}
