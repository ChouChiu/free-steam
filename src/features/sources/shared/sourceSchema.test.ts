import { describe, expect, test } from "bun:test";
import { createSourceValidator, parseSourceHeadersText } from "./sourceSchema";

const validate = createSourceValidator({
  sourcesValidationRequired: "required",
  sourcesValidationGithub: "bad_github",
  sourcesValidationHttp: "bad_http",
  sourcesValidationHeaders: "bad_headers",
});

function form(overrides: Partial<Parameters<typeof validate.url>[1]> = {}) {
  return {
    kind: "git_hub_repo" as const,
    name: "My Repo",
    url: "owner/repo",
    apiKey: "",
    headersText: "",
    ...overrides,
  };
}

describe("createSourceValidator", () => {
  test("accepts valid GitHub owner/repo", () => {
    expect(validate.name("My Repo")).toBeNull();
    expect(
      validate.url("owner/repo-name", form({ url: "owner/repo-name" })),
    ).toBeNull();
  });

  test("rejects malformed GitHub repo", () => {
    expect(validate.url("not-a-repo", form({ url: "not-a-repo" }))).toBe(
      "bad_github",
    );
  });

  test("accepts http(s) URL for http_api and rejects invalid scheme", () => {
    expect(
      validate.url(
        "https://example.com/api/{appid}",
        form({ kind: "http_api", url: "https://example.com/api/{appid}" }),
      ),
    ).toBeNull();
    expect(
      validate.url(
        "ftp://example.com",
        form({ kind: "http_api", url: "ftp://example.com" }),
      ),
    ).toBe("bad_http");
  });

  test("validates custom header JSON for http sources only", () => {
    expect(
      validate.headersText(
        '{"Referer":"https://walftech.com/","User-Agent":"UA"}',
        form({ kind: "http_api" }),
      ),
    ).toBeNull();
    expect(validate.headersText("not json", form({ kind: "http_api" }))).toBe(
      "bad_headers",
    );
    expect(
      validate.headersText('{"X-Test":"a\\r\\nb"}', form({ kind: "http_api" })),
    ).toBe("bad_headers");
    expect(
      validate.headersText("not json", form({ kind: "git_hub_repo" })),
    ).toBeNull();
  });

  test("parses header JSON with apikey placeholders and rejects invalid shapes", () => {
    expect(
      parseSourceHeadersText('{"Authorization":"Bearer {apikey}"}'),
    ).toEqual({ Authorization: "Bearer {apikey}" });
    expect(parseSourceHeadersText("   ")).toEqual({});
    expect(parseSourceHeadersText("[]")).toBeNull();
    expect(parseSourceHeadersText('{"Bad Header":"v"}')).toBeNull();
    expect(parseSourceHeadersText('{"X":1}')).toBeNull();
  });
});
