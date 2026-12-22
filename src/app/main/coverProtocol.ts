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
    } catch {}

    if (!Number.isInteger(appId) || appId <= 0) {
      return textResponse("invalid app_id", 400);
    }

    try {
      const bytes = await container.covers.getOrFetch(
        appId,
        container.http,
        container.configRef().proxy_url,
      );
      const body = (bytes.byteOffset === 0 &&
      bytes.byteLength === bytes.buffer.byteLength
        ? bytes
        : bytes.subarray(0, bytes.byteLength)) as unknown as ArrayBuffer;

      return new Response(body, {
        status: 200,
        headers: {
          "content-type": "image/jpeg",
          "cache-control": "private, no-store",
        },
      });
    } catch {
      return textResponse("cover not found", 404);
    }
  });
}
