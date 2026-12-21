import { create } from "zustand";

interface SystemAccentState {
  accentHex: string | null;
  setAccentHex: (hex: string | null) => void;
}

export const useSystemAccentStore = create<SystemAccentState>((set) => ({
  accentHex: null,
  setAccentHex: (accentHex) => set({ accentHex }),
}));
