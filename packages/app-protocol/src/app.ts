import {
  decodeSystemMessage,
  encodeMessage,
  type AppMessage,
  type SystemMessage,
} from "./messages.ts";

type Init = Extract<SystemMessage, { type: "init" }>;
type Event = Extract<SystemMessage, { type: "event" }>;
type Result = Extract<SystemMessage, { type: "result" }>;

export interface App {
  readonly init: Init;
  readonly ready: () => void;
  readonly write: (text: string, stream?: "stdout" | "stderr") => void;
  readonly open: (name: string, reason: string) => Promise<number>;
  readonly call: (
    handle: number,
    method: string,
    values?: Record<string, unknown>,
  ) => Promise<unknown>;
  readonly close: (handle: number) => void;
  readonly on: (handle: number, listener: (event: Event) => void) => void;
  readonly onStdin: (listener: (text: string) => void) => void;
  readonly onStop: (listener: (reason: string) => void) => void;
  readonly exit: (code: number) => void;
}

interface State {
  readonly pending: Map<string, PromiseWithResolvers<unknown>>;
  readonly handles: Map<number, (event: Event) => void>;
  readonly input: Array<(text: string) => void>;
  readonly stops: Array<(reason: string) => void>;
  readonly started: PromiseWithResolvers<Init>;
}

async function portFromParent(): Promise<MessagePort> {
  const { promise, resolve } = Promise.withResolvers<MessagePort>();

  addEventListener("message", function receive(event) {
    const [port] = event.ports;

    if (!(port && event.data === "connect" && event.source === parent)) {
      return;
    }

    removeEventListener("message", receive);
    resolve(port);
  });

  return promise;
}

function settle(state: State, message: Result) {
  const waiting = message.id === undefined ? undefined : state.pending.get(message.id);

  if (message.id !== undefined) {
    state.pending.delete(message.id);
  }

  if (message.error === undefined) {
    waiting?.resolve(message.value);
  } else {
    waiting?.reject(new Error(message.error));
  }
}

function dispatch(state: State, message: SystemMessage) {
  switch (message.type) {
    case "init": {
      state.started.resolve(message);
      break;
    }

    case "result": {
      settle(state, message);
      break;
    }

    case "event": {
      state.handles.get(message.handle)?.(message);
      break;
    }

    case "stdin": {
      for (const listener of state.input) {
        listener(message.text);
      }

      break;
    }

    case "stop": {
      for (const listener of state.stops) {
        listener(message.reason);
      }

      break;
    }

    case "revoked": {
      state.handles.delete(message.handle);
      break;
    }
  }
}

export async function connectApp(): Promise<App> {
  const port = await portFromParent();
  const counter = { next: 0 };

  const state: State = {
    pending: new Map(),
    handles: new Map(),
    input: [],
    stops: [],
    started: Promise.withResolvers<Init>(),
  };

  function send(message: AppMessage) {
    port.postMessage(encodeMessage(message));
  }

  async function ask(message: AppMessage) {
    counter.next += 1;
    const id = String(counter.next);
    const waiting = Promise.withResolvers<unknown>();

    state.pending.set(id, waiting);

    send({
      ...message,
      id,
    });

    return waiting.promise;
  }

  port.addEventListener("message", (event) => {
    if (typeof event.data === "string") {
      dispatch(state, decodeSystemMessage(event.data));
    }
  });

  port.start();
  const init = await state.started.promise;

  return {
    init,
    ready: () => {
      send({
        v: 1,
        type: "ready",
      });
    },
    write: (text, stream = "stdout") => {
      send({
        v: 1,
        type: "write",
        stream,
        text,
      });
    },
    async open(name, reason) {
      const value = await ask({
        v: 1,
        type: "open",
        interface: name,
        reason,
      });

      if (typeof value !== "number") {
        throw new TypeError("INCOMPATIBLE");
      }

      return value;
    },
    call: async (handle, method, values = {}) =>
      ask({
        v: 1,
        type: "call",
        params: values,
        handle,
        method,
      }),
    close: (handle) => {
      state.handles.delete(handle);

      send({
        v: 1,
        type: "close",
        handle,
      });
    },
    on: (handle, listener) => {
      state.handles.set(handle, listener);
    },
    onStdin: (listener) => {
      state.input.push(listener);
    },
    onStop: (listener) => {
      state.stops.push(listener);
    },
    exit: (code) => {
      send({
        v: 1,
        type: "exit",
        code,
      });
    },
  };
}
