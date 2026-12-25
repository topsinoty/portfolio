import * as z from "zod/mini";

export const installedPrefix = "/installed";

export const installedWorker = "/assets/installed.js";

type Window = Readonly<{ postMessage(message: unknown, transfer: Array<Transferable>): void }>;

type Scope = Readonly<{
  skipWaiting(): Promise<void>;
  clients: Readonly<{ claim(): Promise<void>; get(id: string): Promise<Window | undefined> }>;
}>;

type Extendable = Event & Readonly<{ waitUntil(work: Promise<unknown>): void }>;

type Fetching = Extendable &
  Readonly<{ request: Request; clientId: string; respondWith(response: Promise<Response>): void }>;

const scope = z.custom<Scope>(
  (value) => typeof value === "object" && Boolean(value) && "clients" in new Object(value),
);

const extendable = z.custom<Extendable>((value) => value instanceof Event && "waitUntil" in value);

const fetching = z.custom<Fetching>((value) => value instanceof Event && "respondWith" in value);

const answer = z.instanceof(Uint8Array);

async function ask(worker: Scope, clientId: string, label: string) {
  const page = await worker.clients.get(clientId);

  if (page === undefined) {
    return new Response(undefined, { status: 404 });
  }

  const channel = new MessageChannel();
  const replied = Promise.withResolvers<Uint8Array<ArrayBuffer>>();

  channel.port1.addEventListener("message", (event) => {
    replied.resolve(new Uint8Array(answer.parse(event.data)));
  });
  channel.port1.start();
  page.postMessage({ label }, [channel.port2]);

  return new Response(await replied.promise, {
    headers: { "Content-Type": "text/javascript", "Cache-Control": "no-store" },
  });
}

export function serveInstalled(global: unknown) {
  const worker = scope.parse(global);

  addEventListener("install", (event) => {
    extendable.parse(event).waitUntil(worker.skipWaiting());
  });

  addEventListener("activate", (event) => {
    extendable.parse(event).waitUntil(worker.clients.claim());
  });

  addEventListener("fetch", (event) => {
    const request = fetching.parse(event);
    const { pathname, origin } = new URL(request.request.url);

    if (origin === location.origin && pathname.startsWith(`${installedPrefix}/`)) {
      request.respondWith(ask(worker, request.clientId, pathname.slice(installedPrefix.length)));
    }
  });
}
