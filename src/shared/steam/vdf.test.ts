import { describe, expect, test } from "bun:test";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  mergeDepotKeys,
  readDepotKeys,
  writeDepotKeysAtomicAsync,
} from "./vdf.ts";

const SAMPLE_KEY_A =
  "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
const SAMPLE_KEY_B =
  "fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210";

describe("vdf", () => {
  test("merges depot keys preserving unrelated keys and creates backup", async () => {
    const raw = `"InstallConfigStore"
{
\t"Software"
\t{
\t\t"Valve"
\t\t{
\t\t\t"Steam"
\t\t\t{
\t\t\t\t"AutoUpdateWindowEnabled"\t\t"0"
\t\t\t\t"depots"
\t\t\t\t{
\t\t\t\t\t"1001"
\t\t\t\t\t{
\t\t\t\t\t\t"DecryptionKey"\t\t"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
\t\t\t\t\t}
\t\t\t\t}
\t\t\t}
\t\t}
\t}
}
`;
    const merged = mergeDepotKeys(raw, [
      [1001, SAMPLE_KEY_B],
      [2002, SAMPLE_KEY_A],
    ]);
    expect(merged).toContain('"AutoUpdateWindowEnabled"\t\t"0"');
    const keys = readDepotKeys(merged);
    expect(keys.get(1001)).toBe(SAMPLE_KEY_B);
    expect(keys.get(2002)).toBe(SAMPLE_KEY_A);

    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "fs-vdf-"));
    try {
      const vdfPath = path.join(dir, "config.vdf");
      fs.writeFileSync(vdfPath, raw, "utf8");
      await writeDepotKeysAtomicAsync(vdfPath, [[3003, SAMPLE_KEY_A]]);
      expect(fs.existsSync(path.join(dir, "config.vdf.fs.bak"))).toBe(true);
      const updated = fs.readFileSync(vdfPath, "utf8");
      expect(readDepotKeys(updated).get(3003)).toBe(SAMPLE_KEY_A);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  test("single-pass merge scales cleanly with 100 depots", () => {
    const existingEntries = Array.from(
      { length: 100 },
      (_, i) =>
        `\t\t\t\t\t"${10000 + i}"\n\t\t\t\t\t{\n\t\t\t\t\t\t"DecryptionKey"\t\t"${SAMPLE_KEY_A}"\n\t\t\t\t\t}`,
    ).join("\n");
    const bigVdf = `"InstallConfigStore"\n{\n\t"Software"\n\t{\n\t\t"Valve"\n\t\t{\n\t\t\t"Steam"\n\t\t\t{\n\t\t\t\t"KeepMe"\t\t"1"\n\t\t\t\t"depots"\n\t\t\t\t{\n${existingEntries}\n\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n}\n`;
    const updates: Array<[number, string]> = [];
    for (let i = 0; i < 60; i++) {
      updates.push([i < 30 ? 10000 + i : 20000 + i, SAMPLE_KEY_B]);
    }
    const merged = mergeDepotKeys(bigVdf, updates);
    expect(merged).toContain('"KeepMe"\t\t"1"');
    const keys = readDepotKeys(merged);
    expect(keys.size).toBe(130);
    expect(keys.get(10000)).toBe(SAMPLE_KEY_B);
    expect(keys.get(10050)).toBe(SAMPLE_KEY_A);
    expect(keys.get(20059)).toBe(SAMPLE_KEY_B);
  });

  test("handles escaped quotes alongside unescaped fast-path tokens", () => {
    const vdf = `"InstallConfigStore"\n{\n\t"Software"\n\t{\n\t\t"Valve"\n\t\t{\n\t\t\t"Steam"\n\t\t\t{\n\t\t\t\t"Note"\t\t"hello \\"world\\" path\\\\dir"\n\t\t\t\t"depots"\n\t\t\t\t{\n\t\t\t\t\t"500"\n\t\t\t\t\t{\n\t\t\t\t\t\t"DecryptionKey"\t\t"${SAMPLE_KEY_A}"\n\t\t\t\t\t}\n\t\t\t\t}\n\t\t\t}\n\t\t}\n\t}\n}\n`;
    const merged = mergeDepotKeys(vdf, [[500, SAMPLE_KEY_B]]);
    expect(merged).toContain('"hello \\"world\\" path\\\\dir"');
    expect(readDepotKeys(merged).get(500)).toBe(SAMPLE_KEY_B);
  });
});
