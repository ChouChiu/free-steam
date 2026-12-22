import { describe, expect, it } from "bun:test";
import type { SourceConfig } from "@shared/types/index.ts";
import {
  isCdnSource,
  isDepotHydrator,
  isDepotKeysDbSource,
  sourceNeedsApiKey,
} from "./sourceClassify.ts";

function makeSource(overrides: Partial<SourceConfig>): SourceConfig {
  return {
    id: "test-src",
    name: "Test Source",
    kind: "http_api",
    enabled: true,
    priority: 10,
    repo_or_url: "https://example.com/{appid}.zip",
    api_key: null,
    branch_template: null,
    ...overrides,
  };
}

describe("sourceClassify", () => {
  it("classifies depot hydrator, key DB, CDN, and API-key-required sources", () => {
    const hydrator = makeSource({
      repo_or_url:
        "https://api.example.com/depot/{depotid}/{manifestid}?key={apikey}",
    });
    expect(isDepotHydrator(hydrator)).toBe(true);
    expect(isCdnSource(hydrator)).toBe(false);
    expect(sourceNeedsApiKey(hydrator)).toBe(true);
    expect(sourceNeedsApiKey({ ...hydrator, api_key: "secret" })).toBe(false);

    const keyDb = makeSource({
      repo_or_url: "https://cdn.jsdelivr.net/gh/org/repo/depotkeys.json",
    });
    expect(isDepotKeysDbSource(keyDb)).toBe(true);
    expect(isCdnSource(keyDb)).toBe(false);

    const cdn = makeSource({
      repo_or_url: "https://pub-123.r2.dev/{appid}.zip",
    });
    expect(isCdnSource(cdn)).toBe(true);
    expect(isDepotKeysDbSource(cdn)).toBe(false);

    const github = makeSource({
      kind: "git_hub_repo",
      repo_or_url: "owner/repo",
    });
    expect(isCdnSource(github)).toBe(false);
    expect(isDepotHydrator(github)).toBe(false);
    expect(sourceNeedsApiKey(github)).toBe(false);
  });
});
