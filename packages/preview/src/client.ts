import { previewBase, replySchema, type Reply } from "./protocol.ts";

export interface PreviewClient {
  readonly session: string;
  readonly deliver: (generation: number, files: ReadonlyMap<string, Uint8Array>) => Promise<string>;
  readonly dispose: () => Promise<void>;
}

async function hello(frame: HTMLIFrameElement, origin: string, timeout: number) {
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  const controller = new AbortController();

  addEventListener(
    "message",
    (event) => {
      if (event.origin === origin && event.source === frame.contentWindow) {
        resolve(undefined);
      }
    },
    { signal: controller.signal },
  );

  const timer = setTimeout(() => {
    reject(new Error("The preview host did not answer"));
  }, timeout);

  try {
    await promise;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

async function ask(port: MessagePort, request: unknown): Promise<Reply> {
  const channel = new MessageChannel();
  const { promise, resolve } = Promise.withResolvers<unknown>();

  channel.port1.addEventListener("message", (event) => {
    resolve(event.data);
  });

  channel.port1.start();
  port.postMessage(request, [channel.port2]);
  const reply = replySchema.parse(await promise);

  channel.port1.close();

  return reply;
}

export async function connectPreview(
  host: HTMLElement,
  origin: string,
  session: string,
  timeout = 10_000,
): Promise<PreviewClient> {
  const frame = document.createElement("iframe");

  frame.hidden = true;
  frame.title = "Preview host";
  frame.src = `${origin}/`;
  host.append(frame);

  try {
    await hello(frame, origin, timeout);
  } catch (error) {
    frame.remove();
    throw error;
  }

  const channel = new MessageChannel();

  frame.contentWindow?.postMessage("connect", origin, [channel.port2]);
  channel.port1.start();

  return {
    session,
    async deliver(generation, files) {
      const reply = await ask(channel.port1, {
        type: "deliver",
        files: [...files],
        session,
        generation,
      });

      if (reply.type !== "stored") {
        throw new Error(reply.type === "refused" ? reply.reason : "The preview was not stored");
      }

      return `${origin}${previewBase(session, generation)}`;
    },
    async dispose() {
      try {
        await ask(channel.port1, {
          type: "discard",
          session,
        });
      } finally {
        channel.port1.close();
        frame.remove();
      }
    },
  };
}
