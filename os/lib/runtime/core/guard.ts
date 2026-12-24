import type { Endpoint } from "comlink";
import * as z from "zod/mini";

const requests = new Set(["GET", "SET", "APPLY", "CONSTRUCT", "ENDPOINT"]);
const refused = "";

const segments = z.array(z.string());

const messageSchema = z.object({
  id: z.optional(z.string()),
  type: z.optional(z.string()),
  path: z.optional(segments),
});

type Listener = Parameters<Endpoint["addEventListener"]>[1];

function deliver(listener: Listener, event: MessageEvent) {
  if (typeof listener === "function") {
    listener(event);
  } else {
    listener.handleEvent(event);
  }
}

function isAllowed(type: string | undefined, path: ReadonlyArray<string>, names: object) {
  if (type === undefined || !requests.has(type)) {
    return true;
  }

  const [name = refused] = path;

  return type === "APPLY" && path.length === 1 && Object.hasOwn(names, name);
}

function screened(event: MessageEvent, names: object) {
  const parsed = messageSchema.safeParse(event.data);

  if (parsed.success) {
    const { id, type, path = [] } = parsed.data;

    return isAllowed(type, path, names)
      ? event
      : new MessageEvent("message", {
          data: {
            id,
            type: "APPLY",
            path: [refused],
          },
        });
  }

  return new MessageEvent("message", {
    data: {
      type: "APPLY",
      path: [refused],
    },
  });
}

export function guarded(port: MessagePort, names: object): Endpoint {
  const wrappers = new Map<Listener, (event: MessageEvent) => void>();

  return {
    postMessage: (message: unknown, transfer: Array<Transferable> = []) => {
      port.postMessage(message, transfer);
    },
    start: () => {
      port.start();
    },
    addEventListener(_type, listener) {
      const wrapper = (event: MessageEvent) => {
        deliver(listener, screened(event, names));
      };

      wrappers.set(listener, wrapper);
      port.addEventListener("message", wrapper);
    },
    removeEventListener(_type, listener) {
      const wrapper = wrappers.get(listener);

      if (!wrapper) {
        return;
      }

      port.removeEventListener("message", wrapper);
      wrappers.delete(listener);
    },
  };
}
