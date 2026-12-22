import { describe, expect, test } from "bun:test";
import {
  buildGithubHeaders,
  githubCandidateUrls,
  HttpClientPool,
  isOfficialGithubUrl,
  parseProxyRules,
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

  test("parses HTTP/HTTPS/SOCKS proxy rules and rejects invalid schemes", () => {
    expect(parseProxyRules("http://127.0.0.1:7890")).toEqual({
      proxyRules: "http://127.0.0.1:7890",
    });
    expect(parseProxyRules("socks5h://user:pass@127.0.0.1:10808")).toEqual({
      proxyRules: "socks5://127.0.0.1:10808",
      username: "user",
      password: "pass",
    });
    expect(() => parseProxyRules("ftp://127.0.0.1:21")).toThrow();
  });

  test("http client pool reuses and invalidates transports", async () => {
    const pool = new HttpClientPool();
    const t1 = await pool.getTransportByProxy(null);
    expect(await pool.getTransportByProxy(null)).toBe(t1);
    const t2 = await pool.getTransportByProxy("http://127.0.0.1:7890");
    expect(t2).not.toBe(t1);
    pool.invalidate();
  });

  test("warmOrigins deduplicates by origin and tracks warm state", async () => {
    const seenUrls: string[] = [];
    const pool = new HttpClientPool(async (url) => {
      seenUrls.push(url);
      return new Response(null, { status: 200 });
    });

    await pool.warmOrigins(
      [
        "https://cdn.jsdelivr.net/a",
        "https://cdn.jsdelivr.net/b",
        "https://github.com/org/repo1",
        "https://github.com/org/repo2",
      ],
      { proxy_url: null },
    );

    expect(seenUrls).toHaveLength(2);
    expect(pool.isOriginWarm("https://cdn.jsdelivr.net/c")).toBe(true);
    expect(pool.isOriginWarm("https://github.com/other")).toBe(true);

    // Calling again while warm sends zero extra requests
    await pool.warmOrigins(["https://cdn.jsdelivr.net/d"], { proxy_url: null });
    expect(seenUrls).toHaveLength(2);

    pool.invalidate();
    expect(pool.isOriginWarm("https://cdn.jsdelivr.net/c")).toBe(false);
  });
});
