import { describe, expect, test } from "bun:test";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig, SourceConfig } from "@shared/types/index.ts";
import { buildSourceHeaders, pingHttpApi } from "./httpApi.ts";

function source(overrides: Partial<SourceConfig> = {}): SourceConfig {
  return {
    id: "src",
    name: "Source",
    kind: "http_api",
    enabled: true,
    priority: 10,
    repo_or_url: "https://example.com/{appid}.zip",
    api_key: null,
    branch_template: null,
    headers: {},
    adapter: "auto",
    index_url: null,
    ...overrides,
  };
}

const testCfg = {
  proxy_url: null,
  github_mirror: null,
  github_token: null,
} as unknown as AppConfig;

describe("source headers", () => {
  test("keeps static headers such as Walftech User-Agent and Referer", () => {
    expect(
      buildSourceHeaders(
        source({
          headers: {
            "User-Agent": "Mozilla/5.0",
            Referer: "https://walftech.com/",
          },
        }),
      ),
    ).toEqual({
      "User-Agent": "Mozilla/5.0",
      Referer: "https://walftech.com/",
    });
  });

  test("expands {apikey} in headers and preserves legacy X-API-Key behavior", () => {
    expect(
      buildSourceHeaders(
        source({
          api_key: "secret",
          headers: { Authorization: "Bearer {apikey}" },
        }),
      ),
    ).toEqual({ Authorization: "Bearer secret" });

    expect(buildSourceHeaders(source({ api_key: "secret" }))).toEqual({
      "X-API-Key": "secret",
    });
    expect(
      buildSourceHeaders(
        source({
          api_key: "secret",
          repo_or_url: "https://example.com/{appid}.zip?key={apikey}",
        }),
      ),
    ).toEqual({});
  });

  test("sends custom headers during probe and treats 4xx as unhealthy", async () => {
    let seenHeaders: Record<string, string> | undefined;
    let status = 200;
    const fakeHttp = {
      async getTransportByProxy() {},
      isOriginWarm() {
        return true;
      },
      async request(
        _url: string,
        _cfg: unknown,
        options?: { headers?: Record<string, string> },
      ) {
        seenHeaders = options?.headers;
        return new Response(null, { status });
      },
    } as unknown as HttpClientPool;
    const walftech = source({
      repo_or_url:
        "https://walftech.com/proxy.php?url=https%3A%2F%2Fexample.com%2F{appid}.zip",
      headers: { Referer: "https://walftech.com/" },
    });
    const ok = await pingHttpApi(fakeHttp, walftech, testCfg);
    expect(ok.ok).toBe(true);
    expect(seenHeaders).toEqual({ Referer: "https://walftech.com/" });

    status = 403;
    const failed = await pingHttpApi(fakeHttp, walftech, testCfg);
    expect(failed.ok).toBe(false);
    expect(failed.message).toContain("HTTP 403");
  });
});
