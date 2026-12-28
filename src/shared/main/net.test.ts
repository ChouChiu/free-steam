import { describe, expect, test } from "bun:test";
import {
  buildGithubHeaders,
  githubCandidateUrls,
  HttpClientPool,
  hedgeRace,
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

    await pool.warmOrigins(["https://cdn.jsdelivr.net/d"], { proxy_url: null });
    expect(seenUrls).toHaveLength(2);

    pool.invalidate();
    expect(pool.isOriginWarm("https://cdn.jsdelivr.net/c")).toBe(false);
  });

  test("idle trim keeps Electron transport and response streams usable", async () => {
    let closeCount = 0;
    let sessionCount = 0;
    let loginCount = 0;
    let proxyCount = 0;
    const encoder = new TextEncoder();
    const body = new TransformStream<Uint8Array, Uint8Array>();
    const writer = body.writable.getWriter();
    const pool = new HttpClientPool(undefined, async () => ({
      createSession: () => {
        sessionCount++;
        return {
          fetch: async () => new Response(body.readable),
          setProxy: async () => {
            proxyCount++;
          },
          closeAllConnections: async () => {
            closeCount++;
          },
        };
      },
      subscribeLogin: () => {
        loginCount++;
        return () => {
          loginCount--;
        };
      },
    }));
    const proxy = "http://127.0.0.1:7890";
    const [first, second] = await Promise.all([
      pool.getTransportByProxy(proxy),
      pool.getTransportByProxy(proxy),
    ]);
    expect(second).toBe(first);
    expect([sessionCount, loginCount, proxyCount]).toEqual([1, 1, 1]);

    const response = await pool.requestWithProxy(
      "https://fresh.example",
      proxy,
    );
    const now = Date.now();
    pool.markOriginWarm("https://expired.example", now - 30_000);
    pool.trimIdle(now);
    expect(pool.isOriginWarm("https://expired.example", now - 29_000)).toBe(
      false,
    );
    expect(pool.isOriginWarm("https://fresh.example", now)).toBe(true);
    expect(closeCount).toBe(0);
    expect(await pool.getTransportByProxy(proxy)).toBe(first);

    const text = response.text();
    await writer.write(encoder.encode("response body"));
    await writer.close();
    expect(await text).toBe("response body");

    pool.invalidate();
    expect(closeCount).toBe(0);
    await pool.getTransportByProxy(null);
    expect([sessionCount, loginCount, proxyCount]).toEqual([1, 1, 2]);
    pool.dispose();
    pool.dispose();
    expect([closeCount, loginCount]).toEqual([1, 0]);
    await expect(pool.getTransportByProxy(null)).rejects.toThrow("disposed");
  });

  test("disposal prevents a pending Electron import from opening a session", async () => {
    const gate = Promise.withResolvers<void>();
    let sessionCount = 0;
    const pool = new HttpClientPool(undefined, async () => {
      await gate.promise;
      return {
        createSession: () => {
          sessionCount++;
          throw new Error("unexpected session");
        },
        subscribeLogin: () => () => {},
      };
    });
    const result = pool.getTransportByProxy(null);
    pool.dispose();
    gate.resolve();
    await expect(result).rejects.toThrow("disposed");
    expect(sessionCount).toBe(0);
  });

  test("hedge aborts the loser without aborting the winning response body", async () => {
    const writerReady =
      Promise.withResolvers<WritableStreamDefaultWriter<Uint8Array>>();
    const loserAborted = Promise.withResolvers<void>();
    const outcome = await hedgeRace(
      ["loser", "winner"],
      (candidate, signal) => {
        if (candidate === "loser") {
          return new Promise<Response>((_resolve, reject) => {
            signal.addEventListener(
              "abort",
              () => {
                loserAborted.resolve();
                reject(signal.reason);
              },
              { once: true },
            );
          });
        }
        const stream = new TransformStream<Uint8Array, Uint8Array>();
        const writer = stream.writable.getWriter();
        signal.addEventListener(
          "abort",
          () => {
            void writer.abort(signal.reason).catch(() => undefined);
          },
          { once: true },
        );
        writerReady.resolve(writer);
        return Promise.resolve(new Response(stream.readable));
      },
      { hedgeDelayMs: 0, maxConcurrent: 2 },
    );
    expect(outcome.candidate).toBe("winner");
    await loserAborted.promise;
    const text = outcome.result.text();
    const writer = await writerReady.promise;
    await writer.write(new TextEncoder().encode("winner survives"));
    await writer.close();
    expect(await text).toBe("winner survives");
  });
});
