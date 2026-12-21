import { describe, expect, test } from "bun:test";
import type { LibraryItem, StoreGameDetail } from "@shared/types/index.ts";
import { mergeDlcs, setsEqual } from "./mergeDlcs";

describe("setsEqual", () => {
  test("compares numeric arrays as sets", () => {
    expect(setsEqual([1, 2, 3], [3, 1, 2])).toBe(true);
    expect(setsEqual([1, 2], [1, 2, 3])).toBe(false);
    expect(setsEqual([1, 2], [1, 3])).toBe(false);
  });
});

describe("mergeDlcs", () => {
  test("merges library known dlcs, store details, and fallback installed ids", () => {
    const libraryItem: LibraryItem = {
      app_id: 1,
      name: "Game",
      header_url: "",
      short_description: "",
      release_date: "",
      depot_count: 1,
      manifest_count: 1,
      installed_dlc_ids: [10, 30],
      known_dlcs: [{ app_id: 10, name: "Old Name" }],
      source_id: "src",
    };
    const detail: StoreGameDetail = {
      app_id: 1,
      name: "Game",
      header_url: "",
      short_description: "",
      release_date: "",
      dlcs: [
        { app_id: 10, name: "Updated Name" },
        { app_id: 20, name: "Store DLC" },
      ],
    };

    expect(mergeDlcs(libraryItem, detail)).toEqual([
      { app_id: 10, name: "Updated Name" },
      { app_id: 20, name: "Store DLC" },
      { app_id: 30, name: "DLC 30" },
    ]);
  });
});
