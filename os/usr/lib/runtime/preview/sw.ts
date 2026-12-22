import { sessionsSchema, requestSchema } from "~/usr/lib/runtime/preview/schema";
import { contentType, decode, encode } from "~/usr/lib/runtime/core";
import { keepInside } from "~/usr/lib/runtime/preview/links";
import { previewHeaders } from "~/usr/lib/runtime/preview/protocol";
import type { PreviewReply, PreviewCache, Session } from "~/usr/lib/runtime/preview/types";
import { invoke, isExtendable, isFetch, isPortMessage } from "~/usr/lib/runtime/preview/scope";
import { createPreviewStore } from "~/usr/lib/runtime/preview/store";

const site = new URL(location.href).searchParams.get("site") ?? "";
const cacheName = "preview";
const sessionsKey = "/__sessions";

function keyOf(path: string) {
  return new Request(new URL(path, location.origin));
}

const cache: PreviewCache = {
  async put(key, bytes) {
    const opened = await caches.open(cacheName);

    await opened.put(keyOf(key), new Response(new Uint8Array(bytes)));
  },
  async get(key) {
    const opened = await caches.open(cacheName);
    const found = await opened.match(keyOf(key));

    return found ? new Uint8Array(await found.arrayBuffer()) : undefined;
  },
  async drop(prefix) {
    const opened = await caches.open(cacheName);
    const keys = await opened.keys();
    const stale = keys.filter((request) => new URL(request.url).pathname.startsWith(prefix));

    await Promise.all(stale.map(async (request) => opened.delete(request)));
  },
  async sessions() {
    const opened = await caches.open(cacheName);
    const found = await opened.match(keyOf(sessionsKey));
    const parsed = found ? sessionsSchema.safeParse(await found.json()) : undefined;

    return new Map<string, Session>(parsed?.success ? parsed.data : []);
  },
  async saveSessions(sessions) {
    const opened = await caches.open(cacheName);

    await opened.put(keyOf(sessionsKey), Response.json([...sessions]));
  },
};

const store = createPreviewStore(cache, () => Date.now());

const missing = encode(
  "<!doctype html><title>Preview unavailable</title><p>This preview is no longer available. Run build again.</p>",
);

async function respond(request: Request) {
  const { pathname } = new URL(request.url);
  const bytes = await store.read(pathname);
  const headers = previewHeaders(site);
  const file = pathname.endsWith("/") ? "index.html" : pathname;
  const type = contentType(file);
  const isPage = type.startsWith("text/html");

  if (bytes) {
    const body = isPage ? keepInside(decode(bytes)) : new Uint8Array(bytes);

    return new Response(body, {
      headers: {
        ...headers,
        "Content-Type": type,
      },
    });
  }

  return new Response(missing, {
    status: 404,
    headers: {
      ...headers,
      "Content-Type": "text/html; charset=utf-8",
    },
  });
}

async function handle(data: unknown): Promise<PreviewReply> {
  const request = requestSchema.safeParse(data);

  if (!request.success) {
    return {
      type: "refused",
      reason: "The preview request was not understood",
    };
  }

  if (request.data.type === "discard") {
    return await store.discard(request.data.session);
  }

  return store.deliver(request.data);
}

async function answer(data: unknown, port: MessagePort | undefined) {
  const reply = await handle(data);

  port?.postMessage(reply);
}

addEventListener("install", (event) => {
  if (isExtendable(event)) {
    event.waitUntil(invoke(globalThis, "skipWaiting"));
  }
});

addEventListener("activate", (event) => {
  if (!isExtendable(event)) {
    return;
  }

  const clients: unknown = Reflect.get(globalThis, "clients");

  event.waitUntil(Promise.all([store.sweep(), invoke(clients, "claim")]));
});

addEventListener("message", (event) => {
  if (!isPortMessage(event) || event.origin !== location.origin) {
    return;
  }

  const [port] = event.ports;

  event.waitUntil(answer(event.data, port));
});

addEventListener("fetch", (event) => {
  if (!isFetch(event)) {
    return;
  }

  const url = new URL(event.request.url);

  if (url.origin === location.origin && url.pathname.startsWith("/s/")) {
    event.respondWith(respond(event.request));
  }
});
