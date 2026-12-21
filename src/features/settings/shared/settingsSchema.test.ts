import { describe, expect, test } from "bun:test";
import { createSettingsValidator } from "./settingsSchema";

const validate = createSettingsValidator({
  settingsValidationProxy: "bad_proxy",
  settingsValidationMirror: "bad_mirror",
});

describe("createSettingsValidator", () => {
  test("allows empty proxy and mirror", () => {
    expect(validate.proxy_url("")).toBeNull();
    expect(validate.github_mirror("")).toBeNull();
  });

  test("validates proxy schemes", () => {
    expect(validate.proxy_url("http://127.0.0.1:7890")).toBeNull();
    expect(validate.proxy_url("socks5h://127.0.0.1:1080")).toBeNull();
    expect(validate.proxy_url("127.0.0.1:7890")).toBe("bad_proxy");
  });

  test("validates github mirror URL", () => {
    expect(validate.github_mirror("https://ghproxy.net/")).toBeNull();
    expect(validate.github_mirror("ghproxy.net")).toBe("bad_mirror");
  });
});
