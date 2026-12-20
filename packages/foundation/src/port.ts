import { messageOf } from "./bytes.ts";

type Method = (...parameters: Array<never>) => unknown;
type API<T> = { [K in keyof T]: Method };

export interface Link<Remote extends API<Remote>> {
  readonly signal: AbortSignal;
  call<K extends keyof Remote & string>(
    method: K,
    ...parameters: Parameters<Remote[K]>
  ): Promise<Awaited<ReturnType<Remote[K]>>>;
  send<K extends keyof Remote & string>(method: K, ...parameters: Parameters<Remote[K]>): void;
  expose<T extends API<T>>(handlers: T): void;
  close(): void;
}

function transfers(values: ReadonlyArray<unknown>) {
  return values.filter((value) => value instanceof MessagePort);
}

function response<T>(port: MessagePort, signal: AbortSignal) {
  type Response = { ok: true; value: T } | { ok: false; error: string };
  const { promise, resolve, reject } = Promise.withResolvers<T>();

  function cancel() {
    port.close();
    reject(new Error("CANCELLED"));
  }

  signal.addEventListener("abort", cancel, { once: true });

  port.addEventListener("message", ({ data }: MessageEvent<Response>) => {
    signal.removeEventListener("abort", cancel);
    port.close();

    if (data.ok) {
      resolve(data.value);
    } else {
      reject(new Error(data.error));
    }
  });

  port.addEventListener("messageerror", cancel);
  port.start();

  return promise;
}

export function link<Remote extends API<Remote>>(port: MessagePort): Link<Remote> {
  type Request = Readonly<{
    version: number;
    method: string;
    args: Array<unknown>;
    reply?: MessagePort;
  }>;
  const lifetime = new AbortController();
  const { signal } = lifetime;
  const methods = new Map<string, Method>();

  function close() {
    if (signal.aborted) {
      return;
    }

    lifetime.abort();
    methods.clear();
    port.close();
  }

  async function receive(request: Request) {
    const { method, args, reply } = request;

    try {
      const action = methods.get(method);

      if (!action || request.version !== 1 || !Array.isArray(args)) {
        throw new Error("INVALID_REQUEST");
      }

      const value: unknown = await Reflect.apply(action, undefined, args);

      reply?.postMessage(
        {
          ok: true,
          value,
        },
        transfers([value]),
      );
    } catch (error) {
      if (reply) {
        reply.postMessage({
          ok: false,
          error: messageOf(error),
        });
      } else {
        close();
      }
    } finally {
      reply?.close();
    }
  }

  port.addEventListener("close", close);
  port.addEventListener("messageerror", close);

  port.addEventListener("message", ({ data }: MessageEvent<Request>) => {
    if (data.method === "" && data.version === 1) {
      close();

      return;
    }

    void receive(data);
  });

  port.start();

  return {
    signal,
    expose(handlers) {
      for (const key in handlers) {
        if (Object.hasOwn(handlers, key)) {
          methods.set(key, handlers[key]);
        }
      }
    },
    send(method, ...parameters) {
      if (!signal.aborted) {
        port.postMessage(
          {
            method,
            version: 1,
            args: parameters,
          },
          transfers(parameters),
        );
      }
    },
    async call<K extends keyof Remote & string>(
      method: K,
      ...parameters: Parameters<Remote[K]>
    ): Promise<Awaited<ReturnType<Remote[K]>>> {
      signal.throwIfAborted();
      const { port1, port2 } = new MessageChannel();

      port.postMessage(
        {
          method,
          version: 1,
          args: parameters,
          reply: port2,
        },
        [port2, ...transfers(parameters)],
      );

      return response<Awaited<ReturnType<Remote[K]>>>(port1, signal);
    },
    close() {
      if (signal.aborted) {
        return;
      }

      port.postMessage({
        version: 1,
        method: "",
        args: [],
      });

      close();
    },
  };
}
