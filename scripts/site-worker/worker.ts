import * as z from "zod/mini";
import { canonicalBytes, contentType, decode, encode } from "~/lib/runtime/core";
import { relay, type Download } from "@scripts/site-worker/relay";
import { releasesFolder } from "~/lib/runtime/layout";
import { installedWorker } from "~/boot/installed";

export type ReleaseStore = Readonly<{
  read: (path: string) => Promise<Uint8Array | undefined>;
  write: (path: string, bytes: Uint8Array) => Promise<void>;
}>;
export type SiteWorker = Readonly<{
  fetch: (request: Request) => Promise<Response>;
  publish: (releaseId: string) => Promise<void>;
  rollback: (releaseId: string) => Promise<void>;
  current: () => Promise<string | undefined>;
}>;

const pointerSchema = z.object({ releaseId: z.string(), published: z.array(z.string()) });

const plainText = contentType("txt");
const pointerPath = "/_build.json";
const immutable = "public, max-age=31536000, immutable";
const surprise = "/curious/";

export function securityHeaders(): Record<string, string> {
  return {
    "Content-Security-Policy": [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "style-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "frame-src 'none'",
      "worker-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
}

function bodyOf(bytes: Uint8Array) {
  const buffer = new ArrayBuffer(bytes.byteLength);

  new Uint8Array(buffer).set(bytes);

  return buffer;
}

function parsed<T>(bytes: Uint8Array, schema: z.ZodMiniType<T>): T {
  return schema.parse(JSON.parse(decode(bytes)));
}

function isIndexed(path: string) {
  return ["/dev/", releasesFolder, "/r/"].every((prefix) => !path.startsWith(prefix));
}

function filePath(path: string) {
  return path.endsWith("/") ? `${path}index.html` : path;
}

const workerPolicies = {
  host: "default-src 'none'; script-src data: 'wasm-unsafe-eval'; frame-ancestors 'none'",
};

function workerKind(stored: string) {
  const segments = stored.split("/");

  if (segments[1] !== "releases") {
    return undefined;
  }

  return segments[3] === "_hosts" && segments.length === 5 ? "host" : undefined;
}

function isSafe(path: string) {
  return path.split("/").every((part) => !(part === ".." || part === ".")) && !path.includes("//");
}

export function createSiteWorker(store: ReleaseStore, download: Download = fetch): SiteWorker {
  const headers = securityHeaders();

  function respond(status: number, body: Uint8Array | string, extra: Record<string, string>) {
    const bytes = typeof body === "string" ? encode(body) : body;

    return new Response(status === 204 ? undefined : bodyOf(bytes), {
      status,
      headers: { ...headers, ...extra },
    });
  }

  function missing(path: string) {
    return respond(404, "Not found", {
      "Content-Type": plainText,
      "Cache-Control": "no-cache",
      ...(!isIndexed(path) && { "X-Robots-Tag": "noindex" }),
    });
  }

  async function pointer() {
    const bytes = await store.read(pointerPath);

    return bytes ? parsed(bytes, pointerSchema) : undefined;
  }

  async function serve(stored: string, path: string, cache: string) {
    const bytes = await store.read(filePath(stored));

    if (!bytes) {
      return missing(path);
    }

    const kind = workerKind(stored);

    return respond(200, bytes, {
      ...(kind && { "Content-Security-Policy": workerPolicies[kind] }),
      "Content-Type": contentType(filePath(stored)),
      "Cache-Control": cache,
      ...(path === installedWorker && { "Service-Worker-Allowed": "/" }),
      ...(!isIndexed(path) && { "X-Robots-Tag": "noindex" }),
    });
  }

  async function publish(releaseId: string) {
    const live = await pointer();
    const published = live?.published ?? [];

    if (published.includes(releaseId)) {
      throw new Error(`RELEASE_EXISTS: ${releaseId}`);
    }

    if (!(await store.read(`${releasesFolder}${releaseId}/manifest.json`))) {
      throw new Error(`RELEASE_NOT_FOUND: ${releaseId}`);
    }

    await store.write(
      pointerPath,
      canonicalBytes({ releaseId, published: [...published, releaseId] }),
    );
  }

  async function rollback(releaseId: string) {
    const live = await pointer();

    if (!live?.published.includes(releaseId)) {
      throw new Error(`RELEASE_NOT_PUBLISHED: ${releaseId}`);
    }

    await store.write(pointerPath, canonicalBytes({ releaseId, published: live.published }));
  }

  return {
    publish,
    rollback,
    async current() {
      const live = await pointer();

      return live?.releaseId;
    },
    async fetch(request) {
      const { pathname } = new URL(request.url);

      if (request.method !== "GET" && request.method !== "HEAD") {
        return respond(405, "Method not allowed", {
          Allow: "GET, HEAD",
          "Cache-Control": "no-store",
        });
      }

      if (!isSafe(pathname)) {
        return missing(pathname);
      }

      if (pathname === "/_relay") {
        const { status, body, type } = await relay(new URL(request.url), download);

        return respond(status, body, {
          "Content-Type": type,
          "Cache-Control": "no-store",
          "X-Robots-Tag": "noindex",
        });
      }

      if (pathname === pointerPath) {
        return serve(pointerPath, pathname, "no-store");
      }

      if (pathname.startsWith(releasesFolder)) {
        return serve(pathname, pathname, immutable);
      }

      if (pathname.startsWith("/r/")) {
        return new Response(undefined, {
          status: 302,
          headers: {
            ...headers,
            Location: surprise,
            "Cache-Control": "no-store",
            "X-Robots-Tag": "noindex",
          },
        });
      }

      const live = await pointer();

      if (!live) {
        return respond(503, "No release is live", {
          "Content-Type": plainText,
          "Cache-Control": "no-store",
        });
      }

      return serve(`${releasesFolder}${live.releaseId}${pathname}`, pathname, "no-cache");
    },
  };
}
