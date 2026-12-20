import { createServer } from "node:http";
import type { Files } from "../../packages/foundation/src/index.ts";

const types = new Map([
  ["html", "text/html; charset=utf-8"],
  ["js", "text/javascript; charset=utf-8"],
  ["css", "text/css; charset=utf-8"],
  ["svg", "image/svg+xml"],
  ["png", "image/png"],
  ["woff2", "font/woff2"],
  ["xml", "application/xml"],
]);

export function staticServer(files: Files) {
  return createServer((request, response) => {
    const { pathname } = new URL(request.url ?? "/", "http://localhost");
    const path = pathname.endsWith("/") ? `${pathname}index.html` : pathname;
    const bytes = files.get(path);
    const type = types.get(path.slice(path.lastIndexOf(".") + 1)) ?? "application/octet-stream";

    response.writeHead(bytes ? 200 : 404, {
      "Content-Type": bytes ? type : "text/plain",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    });

    response.end(bytes ?? "Not found");
  });
}
