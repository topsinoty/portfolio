import {
  decodeMessage,
  encodeMessage,
  type AppMessage,
  type SystemMessage,
} from "../../app-protocol/src/index.ts";
import { runnerSchema, type Load } from "./protocol.ts";

export interface AppFrame {
  readonly frame: HTMLIFrameElement;
  readonly send: (message: SystemMessage) => void;
  readonly onMessage: (listener: (message: AppMessage) => void) => void;
  readonly onEnd: (listener: (error?: string) => void) => void;
  readonly stop: (reason: string) => void;
}

async function hello(frame: HTMLIFrameElement, origin: string, timeout: number) {
  const { promise, resolve, reject } = Promise.withResolvers<undefined>();
  const controller = new AbortController();

  addEventListener(
    "message",
    (event) => {
      if (
        event.origin === origin &&
        event.source === frame.contentWindow &&
        event.data === "runner-ready"
      ) {
        resolve(undefined);
      }
    },
    { signal: controller.signal },
  );

  const timer = setTimeout(() => {
    reject(new Error("The app runner did not answer"));
  }, timeout);

  try {
    await promise;
  } finally {
    clearTimeout(timer);
    controller.abort();
  }
}

export async function startApp(
  host: HTMLElement,
  origin: string,
  load: Omit<Load, "v" | "type">,
  timeout = 10_000,
): Promise<AppFrame> {
  const frame = document.createElement("iframe");
  const listeners: Array<(message: AppMessage) => void> = [];
  const ends: Array<(error?: string) => void> = [];

  frame.className = "app-frame";
  frame.title = load.instance;
  frame.src = `${origin}/`;
  frame.setAttribute("allow", "");
  host.append(frame);

  try {
    await hello(frame, origin, timeout);
  } catch (error) {
    frame.remove();
    throw error;
  }

  const channel = new MessageChannel();
  const loaded = Promise.withResolvers<undefined>();

  function end(error?: string) {
    channel.port1.close();
    frame.remove();

    for (const listener of ends) {
      listener(error);
    }
  }

  channel.port1.addEventListener("message", (event) => {
    const parsed = runnerSchema.safeParse(event.data);

    if (!parsed.success || parsed.data.instance !== load.instance) {
      return;
    }

    const message = parsed.data;

    switch (message.type) {
      case "loaded": {
        loaded.resolve(undefined);
        break;
      }

      case "failed": {
        loaded.reject(new Error(message.error));
        end(message.error);
        break;
      }

      case "stopped": {
        end();
        break;
      }

      case "from-app": {
        const decoded = decodeMessage(message.message);

        for (const listener of listeners) {
          listener(decoded);
        }

        break;
      }
    }
  });

  channel.port1.start();
  frame.contentWindow?.postMessage("connect", origin, [channel.port2]);

  channel.port1.postMessage({
    v: 1,
    type: "load",
    ...load,
  });

  await loaded.promise;

  return {
    frame,
    send: (message) => {
      channel.port1.postMessage({
        v: 1,
        type: "to-app",
        instance: load.instance,
        message: encodeMessage(message),
      });
    },
    onMessage: (listener) => {
      listeners.push(listener);
    },
    onEnd: (listener) => {
      ends.push(listener);
    },
    stop: (reason) => {
      channel.port1.postMessage({
        v: 1,
        type: "stop",
        instance: load.instance,
        reason,
      });
    },
  };
}
