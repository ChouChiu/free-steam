import { describe, expect, test } from "bun:test";
import { getDefaultSources } from "./defaults.ts";

describe("getDefaultSources", () => {
  test("returns unique IDs and URLs with strictly ascending priorities", () => {
    const list = getDefaultSources();
    expect(list.length).toBeGreaterThanOrEqual(10);
    const ids = new Set(list.map((s) => s.id));
    const urls = new Set(list.map((s) => s.repo_or_url.toLowerCase()));
    expect(ids.size).toBe(list.length);
    expect(urls.size).toBe(list.length);

    for (let i = 1; i < list.length; i++) {
      expect(list[i].priority).toBeGreaterThan(list[i - 1].priority);
    }
  });

  test("contains only zero-barrier enabled sources with valid formats", () => {
    const list = getDefaultSources();
    for (const src of list) {
      expect(src.enabled).toBe(true);
      expect(src.api_key).toBeNull();
      expect(src.repo_or_url.includes("{apikey}")).toBe(false);
      if (src.kind === "http_api") {
        expect(src.repo_or_url.startsWith("https://")).toBe(true);
      } else {
        expect(/^[^/\s]+\/[^/\s]+$/.test(src.repo_or_url)).toBe(true);
        expect(src.branch_template).toBe("{appid}");
      }
    }
  });
});
