import { describe, expect, test } from "bun:test";
import { raceCandidates } from "./aggregator.ts";

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new Error("aborted"));
      },
      { once: true },
    );
  });
}

describe("raceCandidates (hedged racing)", () => {
  test("beats slow failing sources via concurrent hedging and aborts losers", async () => {
    const aborted: string[] = [];
    const candidates = [
      { id: "slow-1" },
      { id: "slow-2" },
      { id: "fast-3" },
      { id: "never-4" },
    ];
    const t0 = performance.now();
    const winner = await raceCandidates(
      candidates,
      async (c, signal) => {
        signal.addEventListener("abort", () => aborted.push(c.id), {
          once: true,
        });
        if (c.id === "fast-3") {
          await sleep(25, signal);
          return c.id;
        }
        await sleep(800, signal);
        return c.id;
      },
      { hedgeDelayMs: 30, maxConcurrent: 3 },
    );
    const elapsed = performance.now() - t0;

    expect(winner).toBe("fast-3");
    expect(elapsed).toBeLessThan(200);
    expect(aborted).toContain("slow-1");
    expect(aborted).toContain("slow-2");
  });

  test("rejects cleanly when all candidates fail", async () => {
    await expect(
      raceCandidates(
        [{ id: "a" }, { id: "b" }],
        async () => {
          throw new Error("boom");
        },
        { hedgeDelayMs: 10, maxConcurrent: 2 },
      ),
    ).rejects.toThrow("所有清单源均未能获取");
  });
});
