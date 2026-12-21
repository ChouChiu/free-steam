import type { ProbeResult } from "@shared/types/index.ts";
import { create } from "zustand";

interface SourcesProbeState {
  pings: Record<string, ProbeResult>;
  pingingAll: boolean;
  setPing: (id: string, result: ProbeResult) => void;
  setPings: (results: ProbeResult[]) => void;
  setPingingAll: (pinging: boolean) => void;
}

export const useSourcesStore = create<SourcesProbeState>((set) => ({
  pings: {},
  pingingAll: false,
  setPing: (id, result) =>
    set((state) => ({ pings: { ...state.pings, [id]: result } })),
  setPings: (results) =>
    set((state) => {
      const next = { ...state.pings };
      for (const result of results) next[result.source_id] = result;
      return { pings: next };
    }),
  setPingingAll: (pingingAll) => set({ pingingAll }),
}));
