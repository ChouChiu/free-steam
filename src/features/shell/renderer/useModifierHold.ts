import { useEffect, useRef, useState } from "react";

export type HeldModifier = "ctrl" | "meta" | "alt";

export function getTrackedModifier(key: string): HeldModifier | null {
  if (key === "Control") return "ctrl";
  if (key === "Meta") return "meta";
  if (key === "Alt") return "alt";
  return null;
}

export function useModifierHold(delayMs = 0): HeldModifier | null {
  const [held, setHeld] = useState<HeldModifier | null>(null);
  const timerRef = useRef<number | null>(null);
  const activeRef = useRef<HeldModifier | null>(null);

  useEffect(() => {
    const clearTimer = () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };

    const reset = () => {
      clearTimer();
      activeRef.current = null;
      setHeld(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = getTrackedModifier(e.key);
      if (mod === null) {
        // Any non-modifier key indicates a chord/typing action, not a hold.
        reset();
        return;
      }
      if (e.repeat || timerRef.current !== null || activeRef.current !== null) {
        return;
      }
      if (delayMs <= 0) {
        activeRef.current = mod;
        setHeld(mod);
        return;
      }
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        activeRef.current = mod;
        setHeld(mod);
      }, delayMs);
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (getTrackedModifier(e.key) !== null) {
        reset();
      }
    };

    const handleVisibilityChange = () => {
      if (document.hidden) {
        reset();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", reset);
    window.addEventListener("pointerdown", reset);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearTimer();
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", reset);
      window.removeEventListener("pointerdown", reset);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [delayMs]);

  return held;
}
