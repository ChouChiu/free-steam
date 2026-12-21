import { describe, expect, test } from "bun:test";
import { getTrackedModifier } from "./useModifierHold";

describe("getTrackedModifier", () => {
  test("maps Control, Meta, and Alt to tracked modifier identifiers", () => {
    expect(getTrackedModifier("Control")).toBe("ctrl");
    expect(getTrackedModifier("Meta")).toBe("meta");
    expect(getTrackedModifier("Alt")).toBe("alt");
  });

  test("ignores non-tracked keys", () => {
    expect(getTrackedModifier("Shift")).toBeNull();
    expect(getTrackedModifier("k")).toBeNull();
    expect(getTrackedModifier("Escape")).toBeNull();
    expect(getTrackedModifier("Enter")).toBeNull();
  });
});
