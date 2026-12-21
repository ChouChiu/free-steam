import { describe, expect, test } from "bun:test";
import { buildBrandPalette, DEFAULT_BRAND_PALETTE } from "./theme.ts";

describe("dynamic system accent palette", () => {
  test("generates 10 OKLCH shades for valid hex accent", () => {
    const palette = buildBrandPalette("#3b82f6");
    expect(palette).toHaveLength(10);
    expect(palette[0]).toMatch(/^oklch\(/);
    expect(palette[6]).toMatch(/^oklch\(/);
    expect(palette).not.toEqual(DEFAULT_BRAND_PALETTE);
  });

  test("falls back cleanly to default palette on invalid or null input", () => {
    expect(buildBrandPalette(null)).toBe(DEFAULT_BRAND_PALETTE);
    expect(buildBrandPalette(undefined)).toBe(DEFAULT_BRAND_PALETTE);
    expect(buildBrandPalette("not-a-color")).toBe(DEFAULT_BRAND_PALETTE);
  });
});
