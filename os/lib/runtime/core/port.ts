import * as Comlink from "comlink";
import type { API, Link, Method } from "~/lib/runtime/core";
import { guarded } from "~/lib/runtime/core/guard";

const thrown = Comlink.transferHandlers.get("throw");

if (thrown) {
  Comlink.transferHandlers.set("throw", {
    ...thrown,
    serialize(input) {
      const value: unknown = Reflect.get(new Object(input), "value");

      return value instanceof Error
        ? [{ isError: true, value: { name: value.name, message: value.message } }, []]
        : thrown.serialize(input);
    },
  });
}

function marked(value: unknown) {
  return value instanceof MessagePort ? Comlink.transfer(value, [value]) : value;
}

function answer(action: Method) {
  return async (...parameters: Array<never>) =>
    marked(await Reflect.apply(action, undefined, parameters));
}

async function settle(task: unknown, signal: AbortSignal) {
  const { promise, reject } = Promise.withResolvers<never>();

  const cancel = () => {
    reject(new Error("CANCELLED"));
  };

  signal.addEventListener("abort", cancel, { once: true });

  try {
    return await Promise.race([task, promise]);
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export function link<Remote extends API<Remote>>(port: MessagePort): Link<Remote> {
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const wrapped = Comlink.wrap<Remote>(port);
  const methods: Record<string | symbol, Method> = {};

  function end() {
    if (signal.aborted) {
      return;
    }

    lifetime.abort();
    wrapped[Comlink.releaseProxy]();
    port.close();
  }

  async function invoke(name: string, parameters: Array<unknown>) {
    signal.throwIfAborted();

    const action: unknown = Reflect.get(wrapped, name);

    if (typeof action !== "function") {
      throw new TypeError("INVALID_REQUEST");
    }

    for (const value of parameters) {
      marked(value);
    }

    return settle(Reflect.apply(action, undefined, parameters), signal);
  }

  const remote = new Proxy(wrapped, {
    get(target, name) {
      return typeof name !== "string" || name === "then"
        ? Reflect.get(target, name)
        : async (...parameters: Array<unknown>) => invoke(name, parameters);
    },
  });

  methods[Comlink.finalizer] = end;
  port.addEventListener("close", end);

  Comlink.expose(methods, guarded(port, methods));

  return {
    signal,
    remote,
    expose(handlers) {
      for (const key in handlers) {
        if (Object.hasOwn(handlers, key)) {
          methods[key] = answer(handlers[key]);
        }
      }
    },
    send(method, ...parameters) {
      if (signal.aborted) {
        return;
      }

      void (async () => {
        try {
          await invoke(method, parameters);
        } catch {
          end();
        }
      })();
    },
    close: end,
  };
}
