import { useEffect, useState } from "react";

export type HeldModifier = "ctrl" | "meta" | "alt";
const MAP: Record<string, HeldModifier> = {
  Control: "ctrl",
  Meta: "meta",
  Alt: "alt",
};
export const getTrackedModifier = (k: string): HeldModifier | null =>
  MAP[k] ?? null;
export function useModifierHold(): HeldModifier | null {
  const [h, setH] = useState<HeldModifier | null>(null);
  useEffect(() => {
    const off = () => setH(null);
    const dn = (e: Event) => {
      const m = getTrackedModifier((e as KeyboardEvent).key);
      if (!m) off();
      else if (!(e as KeyboardEvent).repeat) setH((p) => p ?? m);
    };
    const up = (e: Event) => {
      if (getTrackedModifier((e as KeyboardEvent).key)) off();
    };
    const vis = () => {
      if (document.hidden) off();
    };
    const ls: [EventTarget, string, EventListener][] = [
      [window, "keydown", dn],
      [window, "keyup", up],
      [window, "blur", off],
      [window, "pointerdown", off],
      [document, "visibilitychange", vis],
    ];
    for (const [t, ev, fn] of ls) t.addEventListener(ev, fn);
    return () => {
      for (const [t, ev, fn] of ls) t.removeEventListener(ev, fn);
    };
  }, []);
  return h;
}
