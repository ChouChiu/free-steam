import { describe, expect, it } from "bun:test";
import { unzipAsync, zipAsync } from "./archive.ts";

describe("native node:zlib archive", () => {
  it("round-trips deflated and stored UTF-8 entries and respects filter", async () => {
    const enc = new TextEncoder();
    const dec = new TextDecoder();
    const input = {
      "1091500.lua": enc.encode(
        'addappid(1091500)\nsetManifestid(1091500, "123")\n'.repeat(20),
      ),
      "depotcache/1091501_999.manifest": new Uint8Array([
        1, 2, 3, 4, 5, 6, 7, 8,
      ]),
      "README.txt": enc.encode("ignore me"),
      "中文/测试.lua": enc.encode("addappid(730)\n"),
    };

    for (const level of [0, 1, 6] as const) {
      const zipped = await zipAsync(input, { level });
      expect(zipped[0]).toBe(0x50);
      expect(zipped[1]).toBe(0x4b);

      const all = await unzipAsync(zipped);
      expect(Object.keys(all).sort()).toEqual(Object.keys(input).sort());
      expect(dec.decode(all["1091500.lua"])).toBe(
        dec.decode(input["1091500.lua"]),
      );
      expect(dec.decode(all["中文/测试.lua"])).toBe("addappid(730)\n");
      expect([...all["depotcache/1091501_999.manifest"]]).toEqual([
        1, 2, 3, 4, 5, 6, 7, 8,
      ]);

      const filtered = await unzipAsync(zipped, ({ name }) =>
        name.endsWith(".lua"),
      );
      expect(Object.keys(filtered).sort()).toEqual([
        "1091500.lua",
        "中文/测试.lua",
      ]);
    }
  });

  it("rejects corrupted ZIP buffers cleanly", async () => {
    await expect(unzipAsync(new Uint8Array([0, 1, 2, 3]))).rejects.toThrow(
      "Invalid ZIP",
    );
  });
});
