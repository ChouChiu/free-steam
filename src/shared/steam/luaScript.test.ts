import { describe, expect, test } from "bun:test";
import { generateLua, parseLua } from "./luaScript.ts";

const SAMPLE_KEY_A =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const SAMPLE_KEY_B =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

describe("luaScript", () => {
  test("round-trips depots, manifests, DLCs, and tokens", () => {
    const lua = generateLua({
      app_id: 730,
      depots: [
        {
          depot_id: 731,
          decryption_key: SAMPLE_KEY_A,
          manifest_id: "123456789012345678",
          flags: 1,
        },
      ],
      dlc_ids: [732, 733],
      tokens: [[730, "tok_abc"]],
    });

    const parsed = parseLua(lua, 730);
    expect(parsed.app_id).toBe(730);
    expect(parsed.depots).toHaveLength(1);
    expect(parsed.depots[0].decryption_key).toBe(SAMPLE_KEY_A);
    expect(parsed.depots[0].manifest_id).toBe("123456789012345678");
    expect(parsed.dlc_ids).toEqual([732, 733]);
    expect(parsed.tokens).toEqual([[730, "tok_abc"]]);
  });

  test("handles comments, 2-arg keyed addappid, bare duplicates, and unquoted gid", () => {
    const scriptText = `
-- addappid(99999, 1, "${SAMPLE_KEY_B}")
addAppId(730) -- base game
addappid(731, "${SAMPLE_KEY_A}") -- 2-arg keyed
addappid(731) -- bare line must not clear key
setmanifestid(731, 987654321012345678, 12345) -- unquoted gid
addtoken(730, 123456789)
addtoken(730, 123456789)
`;
    const parsed = parseLua(scriptText, null);
    expect(parsed.app_id).toBe(730);
    expect(parsed.depots).toHaveLength(1);
    expect(parsed.depots[0].depot_id).toBe(731);
    expect(parsed.depots[0].decryption_key).toBe(SAMPLE_KEY_A);
    expect(parsed.depots[0].manifest_id).toBe("987654321012345678");
    expect(parsed.tokens).toEqual([[730, "123456789"]]);
    expect(parsed.depots.some((d) => d.depot_id === 99999)).toBe(false);
  });
});
