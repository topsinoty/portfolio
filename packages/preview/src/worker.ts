import { encode } from "../../foundation/src/index.ts";
import { previewHeaders } from "./protocol.ts";

export interface PreviewAssets {
  readonly host: Uint8Array;
  readonly sw: Uint8Array;
}

function bodyOf(bytes: Uint8Array) {
  const buffer = new ArrayBuffer(bytes.byteLength);

  new Uint8Array(buffer).set(bytes);

  return buffer;
}

export function createPreviewWorker(site: string, assets: PreviewAssets) {
  const origin = new URL(site).origin;

  const common = {
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Cross-Origin-Resource-Policy": "cross-origin",
  };

  const page = encode(
    `<!doctype html><html lang="en" data-site="${origin}"><head><meta charset="utf-8"><title>Preview host</title><script type="module" src="/host.js"></script></head><body></body></html>`,
  );

  const hostPolicy = [
    "default-src 'none'",
    "script-src 'self'",
    "worker-src 'self'",
    "connect-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
    `frame-ancestors ${origin}`,
  ].join("; ");

  function file(bytes: Uint8Array, type: string) {
    return new Response(bodyOf(bytes), {
      headers: {
        ...common,
        "Content-Type": type,
        "Cache-Control": "no-cache",
        "Content-Security-Policy": hostPolicy,
        "Service-Worker-Allowed": "/",
      },
    });
  }

  return (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);

    if (pathname === "/") {
      return Promise.resolve(file(page, "text/html; charset=utf-8"));
    }

    const script = "text/javascript; charset=utf-8";

    if (pathname === "/host.js") {
      return Promise.resolve(file(assets.host, script));
    }

    if (pathname === "/sw.js") {
      return Promise.resolve(file(assets.sw, script));
    }

    return Promise.resolve(
      new Response("This preview is no longer available. Run build again.", {
        status: 404,
        headers: {
          ...previewHeaders(origin),
          ...common,
          "Content-Type": "text/plain; charset=utf-8",
        },
      }),
    );
  };
}
