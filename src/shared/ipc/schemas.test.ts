import { describe, expect, test } from "bun:test";
import {
  addSourceParamsSchema,
  appIdSchema,
  backendIdSchema,
  installGameParamsSchema,
  settingsPatchSchema,
} from "./schemas.ts";

describe("ipc zod schemas", () => {
  test("validates positive integer appIds", () => {
    expect(appIdSchema.safeParse(1091500).success).toBe(true);
    expect(appIdSchema.safeParse(0).success).toBe(false);
    expect(appIdSchema.safeParse(-5).success).toBe(false);
    expect(appIdSchema.safeParse(1.5).success).toBe(false);
  });

  test("validates installGame params", () => {
    expect(
      installGameParamsSchema.safeParse({
        appId: 730,
        gameName: "CS2",
        action: "install",
        dlcIds: [123],
      }).success,
    ).toBe(true);
    expect(
      installGameParamsSchema.safeParse({
        appId: -1,
        gameName: "Bad",
      }).success,
    ).toBe(false);
  });

  test("validates backend and source schemas", () => {
    expect(backendIdSchema.safeParse("slssteam").success).toBe(true);
    expect(backendIdSchema.safeParse("unknown_backend").success).toBe(false);
    expect(
      addSourceParamsSchema.safeParse({
        name: "My Source",
        url: "owner/repo",
        kind: "git_hub_repo",
      }).success,
    ).toBe(true);
    expect(
      addSourceParamsSchema.safeParse({
        name: "",
        url: "owner/repo",
        kind: "git_hub_repo",
      }).success,
    ).toBe(false);
    expect(
      addSourceParamsSchema.safeParse({
        name: "Header Source",
        url: "https://example.com/{appid}.zip",
        kind: "http_api",
        headers: { Referer: "https://walftech.com/", "X-Test": "{apikey}" },
      }).success,
    ).toBe(true);
    expect(
      addSourceParamsSchema.safeParse({
        name: "Bad Header Source",
        url: "https://example.com/{appid}.zip",
        kind: "http_api",
        headers: { "Bad Name": "value" },
      }).success,
    ).toBe(false);
    expect(
      addSourceParamsSchema.safeParse({
        name: "Injected Header Source",
        url: "https://example.com/{appid}.zip",
        kind: "http_api",
        headers: { "X-Test": "value\r\nInjected: 1" },
      }).success,
    ).toBe(false);
  });

  test("validates settings patch schema", () => {
    expect(
      settingsPatchSchema.safeParse({
        steam_path_override: "",
        greenluma_dir: "",
        export_dir: "",
        proxy_url: "",
        github_mirror: "",
        github_token: "",
        dark_theme: true,
        language: "zh-cn",
      }).success,
    ).toBe(true);
  });
});
