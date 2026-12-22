import { protocol } from "electron";
import type { MainContainer } from "./container.ts";

function textResponse(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: {
      "content-type": "text/plain",
      "cache-control": "no-store",
    },
  });
}

export function registerCoverProtocol(container: MainContainer): void {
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
      const bytes = await container.covers.getOrFetch(
        appId,
        container.http,
        container.configRef().proxy_url,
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
