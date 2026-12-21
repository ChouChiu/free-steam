import { describe, expect, test } from "bun:test";
import { formatSteamPrice } from "./formatPrice";

describe("formatSteamPrice", () => {
  test("formats free, missing, and priced Steam items", () => {
    expect(formatSteamPrice(null, "CNY", "Free")).toBeNull();
    expect(formatSteamPrice(undefined, "USD", "Free")).toBeNull();
    expect(formatSteamPrice(0, "CNY", "Free")).toBe("Free");
    expect(formatSteamPrice(14900, "CNY", "Free")).toBe("¥149");
    expect(formatSteamPrice(1999, "USD", "Free")).toBe("$19.99");
    expect(formatSteamPrice(298000, "JPY", "Free")).toBe("¥2980");
    expect(formatSteamPrice(5000, "EUR", "Free")).toBe("€50");
  });
});
