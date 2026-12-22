import { describe, expect, it } from "bun:test";
import { LANGUAGES } from "@shared/types/index.ts";
import { LOCALES, ZH_DICT } from "./index.tsx";

describe("locale JSON dictionaries", () => {
  it("exposes identical non-empty keys for every registered language", () => {
    const baseKeys = Object.keys(ZH_DICT).sort();
    expect(baseKeys.length).toBeGreaterThan(0);

    for (const language of LANGUAGES) {
      const dict = LOCALES[language];
      expect(Object.keys(dict).sort()).toEqual(baseKeys);
      for (const key of baseKeys) {
        expect(dict[key as keyof typeof dict].trim().length).toBeGreaterThan(0);
      }
    }
  });
});
