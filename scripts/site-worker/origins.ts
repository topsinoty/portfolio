import type { Download } from "@scripts/site-worker/relay";
import type { Handler, OriginMap, Running } from "@scripts/site-worker/types";
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { Files } from "~/lib/runtime/core";
import { createSiteWorker, type ReleaseStore } from "@scripts/site-worker/worker";

export const localOrigins: OriginMap = { site: "http://127.0.0.1:4390" };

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

export async function startOrigins(
  handlers: Partial<Record<keyof OriginMap, Handler>>,
  origins: OriginMap = localOrigins,
): Promise<Running> {
  const names: Array<keyof OriginMap> = ["site"];

  const active = names.flatMap((name) => {
    const handler = handlers[name];

    return handler ? { origin: new URL(origins[name]), handler } : [];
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

export function localServices(distro: Files, download?: Download) {
  const site = createSiteWorker(filesStore(distro), download);

  return { site, handlers: { site: site.fetch } };
}
