import type { PreviewAssets } from "~/usr/lib/runtime/preview/types";
import { encode } from "~/usr/lib/runtime/core";
import { previewHost } from "~/usr/lib/runtime/preview/protocol";

function bodyOf(bytes: Uint8Array) {
  const buffer = new ArrayBuffer(bytes.byteLength);

  new Uint8Array(buffer).set(bytes);

  return buffer;
}

export function createPreviewWorker(site: string, assets: PreviewAssets) {
  const origin = new URL(site).origin;

  return (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);
    const plan = previewHost(origin, pathname);
    let body: ArrayBuffer;

    switch (plan.asset) {
      case "host": {
        body = bodyOf(assets.host);
        break;
      }

      case "sw": {
        body = bodyOf(assets.sw);
        break;
      }

      case "page": {
        body = bodyOf(encode(plan.body));
        break;
      }

      case "missing": {
        body = bodyOf(encode(plan.body));
        break;
      }
    }

    return Promise.resolve(
      new Response(body, {
        status: plan.status,
        headers: plan.headers,
      }),
    );
  };
}
