import * as z from "zod/mini";
import { canonicalBytes, encode, sha256 } from "../../foundation/src/index.ts";
import { verifyManifest } from "../../release/src/index.ts";

export interface ReleaseStore {
  readonly read: (path: string) => Promise<Uint8Array | undefined>;
  readonly write: (path: string, bytes: Uint8Array) => Promise<void>;
}
export interface Origins {
  readonly preview: string;
  readonly runner: string;
  readonly auth: string;
}
export interface SiteWorker {
  readonly fetch: (request: Request) => Promise<Response>;
  readonly publish: (releaseId: string) => Promise<void>;
  readonly rollback: (releaseId: string) => Promise<void>;
  readonly current: () => Promise<string | undefined>;
}

const hash = z.string().check(z.length(64));

const pointerSchema = z.object({
  releaseId: hash,
  manifest: z.string(),
  sha256: hash,
});

const fileSchema = z.object({
  path: z.string(),
  size: z.int(),
  sha256: hash,
});

const manifestSchema = z.object({
  releaseId: hash,
  commit: z.string(),
  sourceDateEpoch: z.int(),
  files: z.array(fileSchema),
});

const plainText = "text/plain; charset=utf-8";

const textTypes = ["ts", "toml", "md", "liquid", "txt"].map((extension): [string, string] => [
  extension,
  plainText,
]);

const types = new Map<string, string>([
  ["html", "text/html; charset=utf-8"],
  ["css", "text/css; charset=utf-8"],
  ["js", "text/javascript; charset=utf-8"],
  ["json", "application/json"],
  ["svg", "image/svg+xml"],
  ["png", "image/png"],
  ["woff2", "font/woff2"],
  ["xml", "application/xml"],
  ...textTypes,
]);

const pointerPath = "/_build.json";
const immutable = "public, max-age=31536000, immutable";
const releasePrefix = "/releases/";

export function contentType(path: string) {
  return types.get(path.slice(path.lastIndexOf(".") + 1)) ?? "application/octet-stream";
}

export function securityHeaders(origins: Origins): Record<string, string> {
  return {
    "Content-Security-Policy": [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      `connect-src 'self' ${origins.auth}`,
      `frame-src ${origins.preview} ${origins.runner}`,
      "worker-src 'self'",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; "),
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "Permissions-Policy": "camera=(self), microphone=(self), geolocation=(), payment=(), usb=()",
    "Cross-Origin-Opener-Policy": "same-origin",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
}

function bodyOf(bytes: Uint8Array) {
  const buffer = new ArrayBuffer(bytes.byteLength);

  new Uint8Array(buffer).set(bytes);

  return buffer;
}

function decode<T>(bytes: Uint8Array, schema: z.ZodMiniType<T>): T {
  return schema.parse(JSON.parse(new TextDecoder().decode(bytes)));
}

function isIndexed(path: string) {
  return ["/dev/", releasePrefix, "/r/"].every((prefix) => !path.startsWith(prefix));
}

function filePath(path: string) {
  return path.endsWith("/") ? `${path}index.html` : path;
}

function isSafe(path: string) {
  return path.split("/").every((part) => !(part === ".." || part === ".")) && !path.includes("//");
}

export function createSiteWorker(store: ReleaseStore, origins: Origins): SiteWorker {
  const headers = securityHeaders(origins);

  function respond(status: number, body: Uint8Array | string, extra: Record<string, string>) {
    const bytes = typeof body === "string" ? encode(body) : body;

    return new Response(status === 204 ? undefined : bodyOf(bytes), {
      status,
      headers: {
        ...headers,
        ...extra,
      },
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

    return bytes ? decode(bytes, pointerSchema) : undefined;
  }

  async function serve(stored: string, path: string, cache: string) {
    const bytes = await store.read(filePath(stored));

    if (!bytes) {
      return missing(path);
    }

    return respond(200, bytes, {
      "Content-Type": contentType(filePath(stored)),
      "Cache-Control": cache,
      ...(!isIndexed(path) && { "X-Robots-Tag": "noindex" }),
    });
  }

  async function verified(releaseId: string) {
    const root = `${releasePrefix}${releaseId}`;
    const manifestBytes = await store.read(`${root}/manifest.json`);

    if (!manifestBytes) {
      throw new Error("RELEASE_NOT_FOUND");
    }

    const manifest = decode(manifestBytes, manifestSchema);

    const files = new Map<string, Uint8Array>();

    await Promise.all(
      manifest.files.map(async (file) => {
        const bytes = await store.read(root + file.path);

        if (bytes) {
          files.set(file.path, bytes);
        }
      }),
    );

    const result = await verifyManifest(files, manifest);

    if (manifest.releaseId !== releaseId || !result.ok) {
      throw new Error("RELEASE_VERIFY_FAILED");
    }

    return {
      releaseId,
      manifest: `${root}/manifest.json`,
      sha256: await sha256(manifestBytes),
    };
  }

  async function point(releaseId: string) {
    await store.write(pointerPath, canonicalBytes(await verified(releaseId)));
  }

  return {
    publish: point,
    rollback: point,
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

      if (pathname === pointerPath) {
        return serve(pointerPath, pathname, "no-store");
      }

      if (pathname.startsWith(releasePrefix)) {
        return serve(pathname, pathname, immutable);
      }

      if (pathname.startsWith("/r/")) {
        const rest = pathname.slice("/r/".length);

        return serve(`${releasePrefix}${rest}`, pathname, "no-cache");
      }

      const live = await pointer();

      if (!live) {
        return respond(503, "No release is live", {
          "Content-Type": plainText,
          "Cache-Control": "no-store",
        });
      }

      return serve(`${releasePrefix}${live.releaseId}${pathname}`, pathname, "no-cache");
    },
  };
}
