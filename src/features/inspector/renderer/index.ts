import { withViewTransition } from "@shared/renderer/lib/utils";
import type { StoreGameSummary } from "@shared/types/index.ts";
import { create } from "zustand";

export const useInspectorStore = create<{
  selectedAppId: number | null;
  selectedSeed: StoreGameSummary | null;
  inspectorOpen: boolean;
  selectGame: (appId: number, seed?: StoreGameSummary | null) => void;
  closeInspector: () => void;
}>((set) => ({
  selectedAppId: null,
  selectedSeed: null,
  inspectorOpen: false,
  selectGame: (selectedAppId, selectedSeed = null) =>
    withViewTransition(() =>
      set({ selectedAppId, selectedSeed, inspectorOpen: true }),
    ),
  closeInspector: () => withViewTransition(() => set({ inspectorOpen: false })),
}));
