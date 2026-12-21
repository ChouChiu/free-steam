import type { BackendId, BackendUpdateInfo } from "@shared/types/index.ts";
import { create } from "zustand";

interface BackendsUpdateState {
  updates: Partial<Record<BackendId, BackendUpdateInfo>>;
  checkingAll: boolean;
  setUpdate: (id: BackendId, info: BackendUpdateInfo) => void;
  setUpdates: (infos: BackendUpdateInfo[]) => void;
  setCheckingAll: (checking: boolean) => void;
}

export const useBackendsStore = create<BackendsUpdateState>((set) => ({
  updates: {},
  checkingAll: false,
  setUpdate: (id, info) =>
    set((state) => ({ updates: { ...state.updates, [id]: info } })),
  setUpdates: (infos) =>
    set((state) => {
      const next = { ...state.updates };
      for (const info of infos) next[info.backend_id] = info;
      return { updates: next };
    }),
  setCheckingAll: (checkingAll) => set({ checkingAll }),
}));
