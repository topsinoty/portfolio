import { verifyManifest, type ReleaseManifest } from "../../release/src/index.ts";

type ReleaseFiles = ReadonlyMap<string, Uint8Array>;

export interface SiteWorker {
  publish(manifest: ReleaseManifest, files: ReleaseFiles): Promise<void>;
  rollback(releaseId: string): void;
  currentRelease(): string | undefined;
  fetch(request: Request): Promise<Response>;
}

function pathFor(request: Request): string {
  const path = new URL(request.url).pathname;

  return path === "/" ? "/index.html" : path;
}

function body(value: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(value.byteLength);

  new Uint8Array(buffer).set(value);

  return buffer;
}

export function createSiteWorker(): SiteWorker {
  const releases = new Map<string, ReleaseFiles>();
  let pointer: string | undefined;

  return {
    async publish(manifest, files) {
      const verification = await verifyManifest(files, manifest);

      if (!verification.ok) {
        throw new Error("RELEASE_VERIFY_FAILED");
      }

      releases.set(
        manifest.releaseId,
        new Map([...files].map(([path, value]) => [path, new Uint8Array(value)])),
      );

      pointer = manifest.releaseId;
    },
    rollback(releaseId) {
      if (!releases.has(releaseId)) {
        throw new Error("RELEASE_NOT_FOUND");
      }

      pointer = releaseId;
    },
    currentRelease: () => pointer,
    fetch(request) {
      if (!pointer) {
        return Promise.resolve(new Response("No release", { status: 503 }));
      }

      const files = releases.get(pointer);
      const value = files?.get(pathFor(request));

      if (!value) {
        return Promise.resolve(new Response("Not found", { status: 404 }));
      }

      return Promise.resolve(
        new Response(body(value), {
          headers: { "cache-control": "public, max-age=31536000, immutable" },
        }),
      );
    },
  };
}
