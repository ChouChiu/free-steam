export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /mac|iphone|ipad|ipod/i.test(
    navigator.platform || navigator.userAgent,
  );
}

export const MOD_KEY = isMacPlatform() ? "⌘" : "Ctrl";

export function formatShortcut(key: string): string {
  return isMacPlatform() ? `${MOD_KEY}${key}` : `${MOD_KEY}+${key}`;
}
