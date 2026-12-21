import { describe, expect, test } from "bun:test";
import { formatReleaseDate } from "./formatReleaseDate";

describe("formatReleaseDate", () => {
  test("normalizes Chinese, English, day-first, and ISO dates", () => {
    expect(formatReleaseDate("2023 年 5 月 31 日", "zh-cn")).toBe(
      "2023年5月31日",
    );
    expect(formatReleaseDate("Mar 16, 2020", "zh-cn")).toBe("2020年3月16日");
    expect(formatReleaseDate("16 Mar, 2020", "zh-cn")).toBe("2020年3月16日");
    expect(formatReleaseDate("2024-08-20", "zh-cn")).toBe("2024年8月20日");

    expect(formatReleaseDate("2023 年 5 月 31 日", "en-us")).toBe(
      "May 31, 2023",
    );
    expect(formatReleaseDate("16 March 2020", "en-us")).toBe("Mar 16, 2020");
    expect(formatReleaseDate("2024-08-20", "en-us")).toBe("Aug 20, 2024");
  });

  test("preserves non-date strings and empty inputs", () => {
    expect(formatReleaseDate("", "zh-cn")).toBe("");
    expect(formatReleaseDate("Coming Soon", "zh-cn")).toBe("Coming Soon");
    expect(formatReleaseDate("Q4 2026", "en-us")).toBe("Q4 2026");
  });
});
