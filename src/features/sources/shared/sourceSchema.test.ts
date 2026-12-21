import { describe, expect, test } from "bun:test";
import { createSourceValidator } from "./sourceSchema";

const validate = createSourceValidator({
  sourcesValidationRequired: "required",
  sourcesValidationGithub: "bad_github",
  sourcesValidationHttp: "bad_http",
});

describe("createSourceValidator", () => {
  test("accepts valid GitHub owner/repo", () => {
    expect(validate.name("My Repo")).toBeNull();
    expect(
      validate.url("owner/repo-name", {
        kind: "git_hub_repo",
        name: "My Repo",
        url: "owner/repo-name",
        apiKey: "",
      }),
    ).toBeNull();
  });

  test("rejects malformed GitHub repo", () => {
    expect(
      validate.url("not-a-repo", {
        kind: "git_hub_repo",
        name: "Bad Repo",
        url: "not-a-repo",
        apiKey: "",
      }),
    ).toBe("bad_github");
  });

  test("accepts http(s) URL for http_api and rejects invalid scheme", () => {
    expect(
      validate.url("https://example.com/api/{appid}", {
        kind: "http_api",
        name: "API",
        url: "https://example.com/api/{appid}",
        apiKey: "secret",
      }),
    ).toBeNull();

    expect(
      validate.url("ftp://example.com", {
        kind: "http_api",
        name: "API",
        url: "ftp://example.com",
        apiKey: "",
      }),
    ).toBe("bad_http");
  });
});
