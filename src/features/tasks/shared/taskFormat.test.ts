import { describe, expect, test } from "bun:test";
import { EN_DICT } from "@app/renderer/i18n/en-us.ts";
import { ZH_DICT } from "@app/renderer/i18n/zh-cn.ts";
import {
  formatTaskAction,
  formatTaskDuration,
  formatTaskStage,
} from "./taskFormat.ts";

describe("taskFormat", () => {
  test("formats structured task stages in zh-cn and en-us", () => {
    expect(formatTaskStage("queued", ZH_DICT)).toBe("排队中");
    expect(formatTaskStage("fetching_manifest", EN_DICT)).toBe("Fetching");
    expect(formatTaskStage("completed", EN_DICT)).toBe("Completed");
  });

  test("formats actions and durations", () => {
    expect(formatTaskAction("update", ZH_DICT)).toBe("更新");
    expect(formatTaskAction("install", EN_DICT)).toBe("Install");
    expect(formatTaskDuration(100, 108, "s")).toBe("8s");
    expect(formatTaskDuration(100, null, "s")).toBeNull();
  });
});
