import { describe, expect, test } from "bun:test";
import {
  extractSmartAppId,
  parseSmartQuery,
  steamHeaderUrl,
} from "./smartQuery.ts";

describe("parseSmartQuery", () => {
  test("handles empty input", () => {
    expect(parseSmartQuery("   ")).toEqual({ kind: "empty" });
    expect(extractSmartAppId("   ")).toBeNull();
  });

  test("parses pure numeric AppIDs", () => {
    expect(parseSmartQuery("1091500")).toEqual({
      kind: "appid",
      appId: 1091500,
      source: "id",
    });
    expect(extractSmartAppId("1091500")).toBe(1091500);
  });

  test("rejects zero as AppID and falls back to keyword", () => {
    expect(parseSmartQuery("0")).toEqual({ kind: "keyword", keyword: "0" });
    expect(extractSmartAppId("0")).toBeNull();
  });

  test("parses Steam store URLs", () => {
    expect(
      parseSmartQuery(
        "https://store.steampowered.com/app/1245620/ELDEN_RING/?l=schinese",
      ),
    ).toEqual({ kind: "appid", appId: 1245620, source: "steam-url" });
  });

  test("parses steam:// URIs and SteamDB URLs", () => {
    expect(parseSmartQuery("steam://install/730")).toEqual({
      kind: "appid",
      appId: 730,
      source: "steam-uri",
    });
    expect(parseSmartQuery("https://steamdb.info/app/2358720/")).toEqual({
      kind: "appid",
      appId: 2358720,
      source: "steamdb",
    });
  });

  test("falls back to keyword search for game names", () => {
    expect(parseSmartQuery("Hades II")).toEqual({
      kind: "keyword",
      keyword: "Hades II",
    });
  });
});

describe("steamHeaderUrl", () => {
  test("builds unified cloudflare CDN URL from AppID", () => {
    expect(steamHeaderUrl(1091500)).toBe(
      "https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/1091500/header.jpg",
    );
  });
});
