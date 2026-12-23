import { describe, expect, test } from "bun:test";
import { parseSteamRunDepotIndex } from "./steamRun.ts";

describe("manifest.steam.run depot index", () => {
  test("parses depot arrays, normalizes ID variants, and sorts", () => {
    expect(
      parseSteamRunDepotIndex({
        depots: [
          { depotid: 732, manifestid: "8558600035293116888", size_bytes: 8 },
          { depot_id: "731", manifest_id: 111 },
          { depotid: "733", manifestid: "333" },
          { depotid: 735, manifestid: Number("479587851880684681") },
          { depotid: "bad", manifestid: "1" },
          { depotid: 734 },
          null,
        ],
      }),
    ).toEqual([
      [731, "111"],
      [732, "8558600035293116888"],
      [733, "333"],
      [734, null],
      [735, null],
    ]);
    expect(parseSteamRunDepotIndex(null)).toEqual([]);
    expect(parseSteamRunDepotIndex({ appid: 730 })).toEqual([]);
  });
});
