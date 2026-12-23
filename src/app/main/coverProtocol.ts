import type { CoverCache } from "@shared/main/coverCache.ts";
import type { HttpClientPool } from "@shared/main/net.ts";
import type { AppConfig } from "@shared/types/index.ts";
import { protocol } from "electron";

export interface CoverProtocolDeps {
  covers: CoverCache;
  http: HttpClientPool;
  configRef: () => Readonly<AppConfig>;
}

function textResponse(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/plain",
      "cache-control": "no-store",
    },
  });
}

export function registerCoverProtocol(deps: CoverProtocolDeps): void {
  protocol.handle("cover", async (request) => {
    let appId = 0;
    try {
      const rawId = new URL(request.url).pathname.replace(/^\/+|\/+$/g, "");
      if (/^\d+$/.test(rawId)) appId = Number(rawId);
    } catch {
      appId = 0;
    }

    if (!Number.isInteger(appId) || appId <= 0) {
      return textResponse("invalid app_id", 400);
    }

    try {
      const bytes = await deps.covers.getOrFetch(
        appId,
        deps.http,
        deps.configRef().proxy_url,
      );
      return new Response(
        Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength),
        {
          status: 200,
          headers: {
            "content-type": "image/jpeg",
            "cache-control": "private, max-age=3600",
          },
        },
      );
    } catch {
      return textResponse("cover not found", 404);
    }
  });
}
