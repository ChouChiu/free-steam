import { withViewTransition } from "@shared/renderer/lib/motion";
import type { StoreGameSummary } from "@shared/types/index.ts";
import { create } from "zustand";

interface InspectorState {
  selectedAppId: number | null;
  selectedSeed: StoreGameSummary | null;
  inspectorOpen: boolean;
  selectGame: (appId: number, seed?: StoreGameSummary | null) => void;
  closeInspector: () => void;
}

export const useInspectorStore = create<InspectorState>((set) => ({
  selectedAppId: null,
  selectedSeed: null,
  inspectorOpen: false,
  selectGame: (appId, seed = null) => {
    withViewTransition(() => {
      set({
        selectedAppId: appId,
        selectedSeed: seed,
        inspectorOpen: true,
      });
    });
  },
  closeInspector: () => {
    withViewTransition(() => {
      set({ inspectorOpen: false });
    });
  },
}));
