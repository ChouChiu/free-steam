import { describe, expect, test } from "bun:test";
import {
  buildGithubHeaders,
  githubCandidateUrls,
  HttpClientPool,
  isOfficialGithubUrl,
  rewriteGithubUrl,
} from "./net.ts";

describe("net", () => {
  test("github mirror candidates and token safety", () => {
    expect(isOfficialGithubUrl("https://api.github.com/repos/a/b")).toBe(true);
    expect(
      isOfficialGithubUrl("https://codeload.github.com/a/b/zip/refs/heads/730"),
    ).toBe(true);
    expect(
      isOfficialGithubUrl(
        "https://gh-proxy.org/https://raw.githubusercontent.com/a/b/main/x",
      ),
    ).toBe(false);

    const codeload =
      "https://codeload.github.com/SteamAutoCracks/ManifestHub/zip/refs/heads/730";
    expect(rewriteGithubUrl(codeload, "https://gh-proxy.org")).toBe(
      `https://gh-proxy.org/${codeload}`,
    );
    expect(
      rewriteGithubUrl(
        "https://api.github.com/repos/a/b",
        "https://gh-proxy.org",
      ),
    ).toBe("https://api.github.com/repos/a/b");

    const withoutMirror = githubCandidateUrls(codeload, null);
    expect(withoutMirror[0]).toBe(codeload);
    const withMirror = githubCandidateUrls(codeload, "https://custom.mirror");
    expect(withMirror[0]).toBe(`https://custom.mirror/${codeload}`);
    expect(withMirror[withMirror.length - 1]).toBe(codeload);

    const cfg = { github_token: "ghp_secret" };
    expect(
      buildGithubHeaders("https://api.github.com/repos/a/b", cfg).Authorization,
    ).toBe("Bearer ghp_secret");
    expect(
      buildGithubHeaders(`https://gh-proxy.org/${codeload}`, cfg).Authorization,
    ).toBeUndefined();
  });

  test("http client pool reuses and invalidates", async () => {
    const pool = new HttpClientPool();
    const d1 = await pool.getDispatcher({ proxy_url: null });
    expect(await pool.getDispatcher({ proxy_url: null })).toBe(d1);
    const d2 = await pool.getDispatcher({ proxy_url: "http://127.0.0.1:7890" });
    expect(d2).not.toBe(d1);
    pool.invalidate();
  });
});
