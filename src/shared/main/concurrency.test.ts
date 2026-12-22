import { describe, expect, test } from "bun:test";
import { createLimiter } from "./concurrency.ts";

describe("createLimiter", () => {
  test("bounds concurrent execution and preserves resolved values", async () => {
    const limit = createLimiter(2);
    let active = 0;
    let maxActive = 0;

    const results = await Promise.all(
      [1, 2, 3, 4, 5].map((value) =>
        limit(async () => {
          active++;
          maxActive = Math.max(maxActive, active);
          await new Promise((resolve) => setTimeout(resolve, 10));
          active--;
          return value * 2;
        }),
      ),
    );

    expect(maxActive).toBe(2);
    expect(results).toEqual([2, 4, 6, 8, 10]);
  });
});
