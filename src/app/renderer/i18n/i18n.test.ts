import { describe, expect, it } from "bun:test";
import { EN_DICT } from "./en-us";
import { ZH_DICT } from "./zh-cn";

describe("feature-sliced i18n dictionaries", () => {
  it("zh-cn and en-us expose identical non-empty keys", () => {
    const zhKeys = Object.keys(ZH_DICT).sort();
    const enKeys = Object.keys(EN_DICT).sort();
    expect(enKeys).toEqual(zhKeys);

    for (const key of zhKeys as (keyof typeof ZH_DICT)[]) {
      expect(ZH_DICT[key].trim().length).toBeGreaterThan(0);
      expect(EN_DICT[key].trim().length).toBeGreaterThan(0);
    }
  });
});
