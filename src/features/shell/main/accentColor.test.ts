import { describe, expect, test } from "bun:test";
import {
  normalizeHexAccent,
  parseKdeGlobalsAccent,
  parseLinuxPortalAccent,
} from "./accentColor.ts";

describe("accentColor", () => {
  test("normalizes Electron RGBA and RGB hex strings", () => {
    expect(normalizeHexAccent("147c94ff")).toBe("#147c94");
    expect(normalizeHexAccent("#3B82F6")).toBe("#3b82f6");
    expect(normalizeHexAccent("invalid")).toBeNull();
    expect(normalizeHexAccent(null)).toBeNull();
  });

  test("parses XDG desktop portal accent-color Read and SettingChanged outputs", () => {
    expect(
      parseLinuxPortalAccent("(<(0.0784313753, 0.4862745106, 0.5803921819)>,)"),
    ).toBe("#147c94");
    expect(
      parseLinuxPortalAccent(
        "/org/freedesktop/portal/desktop: org.freedesktop.portal.Settings.SettingChanged ('org.freedesktop.appearance', 'accent-color', <(0.3764705956, 0.2862745225, 0.5058823824)>)",
      ),
    ).toBe("#604981");
    expect(parseLinuxPortalAccent("(<(1.0, 0.0, 0.5)>,)")).toBe("#ff0080");
    expect(parseLinuxPortalAccent("(<(1.5, 0.0, 0.0)>,)")).toBeNull();
    expect(parseLinuxPortalAccent("nothing")).toBeNull();
  });

  test("parses KDE kdeglobals AccentColor inside [General]", () => {
    const sample = `[Colors:View]
AccentColor=1,2,3

[General]
AccentColor=129,95,175
accentColorFromWallpaper=true
`;
    expect(parseKdeGlobalsAccent(sample)).toBe("#815faf");
    expect(parseKdeGlobalsAccent("[General]\nAccentColor=300,0,0")).toBeNull();
    expect(parseKdeGlobalsAccent("[Other]\nAccentColor=10,20,30")).toBeNull();
  });
});
