import { describe, expect, test } from "bun:test";
import type { LibraryItem } from "@shared/types/index.ts";
import { filterAndSortLibrary } from "./libraryFilters.ts";

const sample: LibraryItem[] = [
  {
    app_id: 20,
    name: "Portal 2",
    header_url: "",
    short_description: "",
    release_date: "",
    depot_count: 1,
    manifest_count: 1,
    installed_dlc_ids: [],
    known_dlcs: [],
    source_id: "",
  },
  {
    app_id: 10,
    name: "Cyberpunk 2077",
    header_url: "",
    short_description: "",
    release_date: "",
    depot_count: 2,
    manifest_count: 2,
    installed_dlc_ids: [100, 101],
    known_dlcs: [],
    source_id: "",
  },
  {
    app_id: 30,
    name: "portal 10",
    header_url: "",
    short_description: "",
    release_date: "",
    depot_count: 1,
    manifest_count: 1,
    installed_dlc_ids: [200],
    known_dlcs: [],
    source_id: "",
  },
];

describe("filterAndSortLibrary", () => {
  test("filters by keyword or AppID", () => {
    expect(
      filterAndSortLibrary(sample, {
        query: "cyber",
        filterBy: "all",
        sortBy: "name",
      }).map((i) => i.app_id),
    ).toEqual([10]);
    expect(
      filterAndSortLibrary(sample, {
        query: "30",
        filterBy: "all",
        sortBy: "name",
      }).map((i) => i.app_id),
    ).toEqual([30]);
  });

  test("filters games with DLC only", () => {
    expect(
      filterAndSortLibrary(sample, {
        query: "",
        filterBy: "with_dlc",
        sortBy: "appid",
      }).map((i) => i.app_id),
    ).toEqual([10, 30]);
  });

  test("sorts by name, appid, and dlc count", () => {
    expect(
      filterAndSortLibrary(sample, {
        query: "",
        filterBy: "all",
        sortBy: "appid",
      }).map((i) => i.app_id),
    ).toEqual([10, 20, 30]);
    expect(
      filterAndSortLibrary(sample, {
        query: "",
        filterBy: "all",
        sortBy: "dlc",
      }).map((i) => i.app_id),
    ).toEqual([10, 30, 20]);
  });

  test("uses numeric case-insensitive collator ordering", () => {
    expect(
      filterAndSortLibrary(sample, {
        query: "",
        filterBy: "all",
        sortBy: "name",
      }).map((i) => i.name),
    ).toEqual(["Cyberpunk 2077", "Portal 2", "portal 10"]);
  });
});
