import { flushSync } from "react-dom";

interface DocumentWithViewTransition {
  startViewTransition?: (update: () => void) => { finished: Promise<void> };
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Triggers a native GPU-composited View Transition when safe and supported;
 * skips `startViewTransition` inside Electron Linux Wayland where Viz
 * SharedImage surface copies can emit blank frames, relying on `.pageMotion`
 * GPU keyframe transitions instead.
 */
export function withViewTransition(update: () => void): void {
  const doc =
    typeof document !== "undefined"
      ? (document as DocumentWithViewTransition)
      : null;
  const isElectronLinux =
    typeof navigator !== "undefined" &&
    navigator.userAgent.includes("Electron") &&
    navigator.userAgent.includes("Linux");
  if (!doc?.startViewTransition || prefersReducedMotion() || isElectronLinux) {
    update();
    return;
  }
  doc.startViewTransition(() => {
    flushSync(update);
  });
}
