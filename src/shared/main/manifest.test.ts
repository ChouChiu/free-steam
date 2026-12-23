import { describe, expect, test } from "bun:test";
import { type ManifestBundle, mergeMissingManifestData } from "./manifest.ts";

const KEY_A = "a".repeat(64);
const KEY_B = "b".repeat(64);
const KEY_C = "c".repeat(64);
const KEY_D = "d".repeat(64);
const MANIFEST_A = new Uint8Array([0xd0, 0x17, 0xf6, 0x71, 1]);
const MANIFEST_B = new Uint8Array([0xd0, 0x17, 0xf6, 0x71, 2]);
const MANIFEST_C = new Uint8Array([0xd0, 0x17, 0xf6, 0x71, 3]);

function bundle(
  sourceId: string,
  depots: ManifestBundle["depots"],
): ManifestBundle {
  return {
    app_id: 730,
    source_id: sourceId,
    depots,
    dlc_ids: [],
    tokens: [],
  };
}

describe("mergeMissingManifestData", () => {
  test("fills missing fields, appends donor-only depots, and does not overwrite mismatched pins", () => {
    const target = bundle("fast", [
      {
        depot_id: 731,
        manifest_id: "10",
        decryption_key: null,
        manifest_filename: null,
        manifest_bytes: null,
      },
      {
        depot_id: 732,
        manifest_id: "20",
        decryption_key: KEY_A,
        manifest_filename: null,
        manifest_bytes: null,
      },
    ]);
    target.dlc_ids = [1];
    target.tokens = [[10, "old"]];

    const donor = bundle("archive", [
      {
        depot_id: 731,
        manifest_id: "10",
        decryption_key: KEY_B,
        manifest_filename: "731_10.manifest",
        manifest_bytes: MANIFEST_A,
      },
      {
        depot_id: 732,
        manifest_id: "99",
        decryption_key: KEY_C,
        manifest_filename: "732_99.manifest",
        manifest_bytes: MANIFEST_B,
      },
      {
        depot_id: 733,
        manifest_id: "30",
        decryption_key: KEY_D,
        manifest_filename: "733_30.manifest",
        manifest_bytes: MANIFEST_C,
      },
      {
        depot_id: 734,
        manifest_id: "40",
        decryption_key: null,
        manifest_filename: "734_40.manifest",
        manifest_bytes: MANIFEST_C,
      },
    ]);
    donor.dlc_ids = [2, 1];
    donor.tokens = [
      [10, "new"],
      [11, "token"],
    ];

    expect(mergeMissingManifestData(target, donor)).toBe(2);
    const byId = new Map(target.depots.map((depot) => [depot.depot_id, depot]));
    expect(byId.get(731)).toMatchObject({
      manifest_id: "10",
      decryption_key: KEY_B,
      manifest_filename: "731_10.manifest",
    });
    expect(byId.get(731)?.manifest_bytes).toEqual(MANIFEST_A);
    expect(byId.get(732)).toMatchObject({
      manifest_id: "20",
      decryption_key: KEY_A,
      manifest_bytes: null,
    });
    expect(byId.get(733)?.manifest_bytes).toEqual(MANIFEST_C);
    expect(byId.has(734)).toBe(false);
    expect(target.depots.map((depot) => depot.depot_id)).toEqual([
      731, 732, 733,
    ]);
    expect(target.dlc_ids).toEqual([1, 2]);
    expect(target.tokens).toEqual([
      [10, "old"],
      [11, "token"],
    ]);
  });
});
