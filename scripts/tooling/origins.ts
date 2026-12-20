import { execFile } from "node:child_process";
import { once } from "node:events";
import { promisify } from "node:util";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Files } from "../../packages/foundation/src/index.ts";
import { createPreviewWorker } from "../../packages/preview/src/index.ts";
import { createSiteWorker, type ReleaseStore } from "../../packages/site-worker/src/index.ts";
import { bundle } from "./compile.ts";

const run = promisify(execFile);

export type Handler = (request: Request) => Promise<Response>;

export interface OriginMap {
  readonly site: string;
  readonly preview: string;
  readonly runner: string;
  readonly auth: string;
  readonly github: string;
}

export const localOrigins: OriginMap = {
  site: "http://127.0.0.1:4390",
  preview: "http://127.0.0.1:4391",
  runner: "http://127.0.0.1:4392",
  auth: "http://127.0.0.1:4393",
  github: "http://127.0.0.1:4394",
};

export const testOrigins: OriginMap = {
  site: "http://127.0.0.1:4490",
  preview: "http://127.0.0.1:4491",
  runner: "http://127.0.0.1:4492",
  auth: "http://127.0.0.1:4493",
  github: "http://127.0.0.1:4494",
};

export function originEnvironment(origins: OriginMap): Record<string, string> {
  return {
    SITE_ORIGIN: origins.site,
    PREVIEW_ORIGIN: origins.preview,
    RUNNER_ORIGIN: origins.runner,
    AUTH_ORIGIN: origins.auth,
  };
}

export async function buildFor(origins: OriginMap, out: string) {
  await run(process.execPath, ["scripts/build-site.ts"], {
    env: {
      ...process.env,
      ...originEnvironment(origins),
      OUT_DIR: out,
    },
  });
}

async function requestOf(message: IncomingMessage, origin: string): Promise<Request> {
  const headers = new Headers();

  for (const [name, value] of Object.entries(message.headers)) {
    if (typeof value === "string") {
      headers.set(name, value);
    }
  }

  const method = message.method ?? "GET";
  const hasBody = method !== "GET" && method !== "HEAD";

  return new Request(new URL(message.url ?? "/", origin), {
    method,
    headers,
    ...(hasBody && { body: Buffer.concat(await message.toArray()) }),
  });
}

export function serveFetch(origin: string, handler: Handler): Server {
  return createServer((message, response) => {
    void (async () => {
      const result = await handler(await requestOf(message, origin));
      const body = new Uint8Array(await result.arrayBuffer());

      response.writeHead(result.status, Object.fromEntries(result.headers));
      response.end(message.method === "HEAD" ? undefined : body);
    })().catch((error: unknown) => {
      response.writeHead(500, { "Content-Type": "text/plain" });
      response.end(String(error));
    });
  });
}

export function filesStore(files: Files): ReleaseStore {
  const data = new Map(files);

  return {
    read: (path) => Promise.resolve(data.get(path)),
    write(path, bytes) {
      data.set(path, bytes);

      return Promise.resolve();
    },
  };
}

export interface Running {
  readonly origins: OriginMap;
  readonly close: () => Promise<void>;
}

export async function startOrigins(
  handlers: Partial<Record<keyof OriginMap, Handler>>,
  origins: OriginMap = localOrigins,
): Promise<Running> {
  const names: Array<keyof OriginMap> = ["site", "preview", "runner", "auth", "github"];

  const active = names.flatMap((name) => {
    const handler = handlers[name];

    return handler
      ? {
          origin: new URL(origins[name]),
          handler,
        }
      : [];
  });

  const servers = await Promise.all(
    active.map(async ({ origin, handler }) => {
      const server = serveFetch(origin.origin, handler);

      server.listen(Number(origin.port), origin.hostname);
      await once(server, "listening");

      return server;
    }),
  );

  return {
    origins,
    async close() {
      await Promise.all(
        servers.map(async (server) => {
          server.closeAllConnections();
          server.close();
          await once(server, "close");
        }),
      );
    },
  };
}

export async function localServices(distribution: Files, origins: OriginMap = localOrigins) {
  const site = createSiteWorker(filesStore(distribution), origins);

  const preview = createPreviewWorker(origins.site, {
    host: await bundle("packages/preview/src/host.ts"),
    sw: await bundle("packages/preview/src/sw.ts"),
  });

  return {
    site,
    handlers: {
      site: site.fetch,
      preview,
    },
  };
}
