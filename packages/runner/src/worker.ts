import { encode } from "../../foundation/src/index.ts";

function bodyOf(bytes: Uint8Array) {
  const buffer = new ArrayBuffer(bytes.byteLength);

  new Uint8Array(buffer).set(bytes);

  return buffer;
}

export function runnerPolicy(site: string) {
  return [
    "default-src 'none'",
    "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
    "style-src 'unsafe-inline'",
    "img-src data: blob:",
    "media-src data: blob:",
    "font-src data:",
    "connect-src 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "form-action 'none'",
    "base-uri 'none'",
    `frame-ancestors ${site}`,
  ].join("; ");
}

export function createRunnerWorker(site: string, host: Uint8Array) {
  const origin = new URL(site).origin;

  const headers = {
    "Content-Security-Policy": runnerPolicy(origin),
    "Permissions-Policy":
      "camera=(), microphone=(), geolocation=(), display-capture=(), usb=(), payment=()",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow",
    "Cross-Origin-Resource-Policy": "cross-origin",
    "Cache-Control": "no-cache",
  };

  const page = encode(
    `<!doctype html><html lang="en" data-site="${origin}"><head><meta charset="utf-8"><title>App runner</title><style>html,body,iframe{margin:0;border:0;inline-size:100%;block-size:100%;display:block}</style><script type="module" src="/host.js"></script></head><body></body></html>`,
  );

  return (request: Request): Promise<Response> => {
    const { pathname } = new URL(request.url);

    if (pathname === "/") {
      return Promise.resolve(
        new Response(bodyOf(page), {
          headers: {
            ...headers,
            "Content-Type": "text/html; charset=utf-8",
          },
        }),
      );
    }

    if (pathname === "/host.js") {
      return Promise.resolve(
        new Response(bodyOf(host), {
          headers: {
            ...headers,
            "Content-Type": "text/javascript; charset=utf-8",
          },
        }),
      );
    }

    return Promise.resolve(
      new Response("Not found", {
        status: 404,
        headers: {
          ...headers,
          "Content-Type": "text/plain; charset=utf-8",
        },
      }),
    );
  };
}
