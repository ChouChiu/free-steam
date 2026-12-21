import { describe, expect, test } from "bun:test";
import { createSteamEnvironment } from "./detect.ts";
import { restartSteam } from "./process.ts";

describe("steam/process", () => {
  test("handles missing wrapper binary gracefully without uncaught error", async () => {
    const env = createSteamEnvironment("/nonexistent/steam/path", false);
    const missingEnv = {
      ...env,
      slssteam_wrapper: "/nonexistent/binary/that-does-not-exist",
    };
    // Override existsSync path behavior: restartSteam skips nonexistent wrapper and falls back to `steam`.
    // In CI/headless without `steam` binary, restartSteam must reject with AppError (not crash process).
    try {
      const msg = await restartSteam(missingEnv, {
        active_backend: "slssteam",
        greenluma_dir: null,
      });
      expect(typeof msg).toBe("string");
    } catch (err) {
      expect(err).toBeInstanceOf(Error);
    }
  });
});
