import { decodeMessage, decodeSystemMessage, encodeMessage } from "../../app-protocol/src/index.ts";
import { sha256 } from "../../foundation/src/index.ts";
import { checkApp } from "./check.ts";
import { documentFor } from "./document.ts";
import { readyLimit, siteSchema, stopLimit, type Load, type RunnerMessage } from "./protocol.ts";

const site = document.documentElement.dataset["site"] ?? "";

interface Running {
  readonly instance: string;
  readonly frame: HTMLIFrameElement;
  readonly app: MessagePort;
  isReady: boolean;
  timer: ReturnType<typeof setTimeout>;
}

const state: { running?: Running; site?: MessagePort } = {};

function tell(message: RunnerMessage) {
  state.site?.postMessage(message);
}

function finish(running: Running) {
  clearTimeout(running.timer);
  running.app.close();
  running.frame.remove();
  delete state.running;

  tell({
    v: 1,
    type: "stopped",
    instance: running.instance,
  });
}

function fail(instance: string, error: string) {
  if (state.running?.instance === instance) {
    clearTimeout(state.running.timer);
    state.running.app.close();
    state.running.frame.remove();
    delete state.running;
  }

  tell({
    v: 1,
    type: "failed",
    instance,
    error,
  });
}

function fromApp(running: Running, data: unknown) {
  if (typeof data !== "string") {
    return;
  }

  const message = decodeMessage(data);

  if (message.type === "ready" && !running.isReady) {
    running.isReady = true;
    clearTimeout(running.timer);
  }

  tell({
    v: 1,
    type: "from-app",
    instance: running.instance,
    message: encodeMessage(message),
  });

  if (message.type === "exit") {
    finish(running);
  }
}

function frameFor(load: Load) {
  const frame = document.createElement("iframe");

  frame.setAttribute("sandbox", "allow-scripts");
  frame.setAttribute("allow", "");
  frame.referrerPolicy = "no-referrer";
  frame.title = load.instance;
  frame.srcdoc = documentFor(load);

  return frame;
}

async function start(load: Load) {
  const check = checkApp({
    format: load.format,
    bytes: load.bytes.byteLength,
    maxBytes: load.maxBytes,
  });

  if (!check.ok) {
    fail(load.instance, check.code);

    return;
  }

  if (state.running || (await sha256(load.bytes)) !== load.sha256) {
    fail(load.instance, state.running ? "BUSY" : "HASH_MISMATCH");

    return;
  }

  const frame = frameFor(load);
  const channel = new MessageChannel();

  const running: Running = {
    frame,
    instance: load.instance,
    app: channel.port1,
    isReady: false,
    timer: setTimeout(() => {
      fail(load.instance, "NOT_READY");
    }, readyLimit),
  };

  state.running = running;

  channel.port1.addEventListener("message", (event) => {
    try {
      fromApp(running, event.data);
    } catch {
      tell({
        v: 1,
        type: "from-app",
        instance: running.instance,
        message:
          '{"v":1,"type":"write","stream":"stderr","text":"A message from the app was refused"}',
      });
    }
  });

  channel.port1.start();

  frame.addEventListener(
    "load",
    () => {
      frame.contentWindow?.postMessage("connect", {
        targetOrigin: "*",
        transfer: [channel.port2],
      });

      running.app.postMessage(
        encodeMessage({
          v: 1,
          type: "init",
          instance: load.instance,
          args: load.args,
          env: load.env,
        }),
      );

      tell({
        v: 1,
        type: "loaded",
        instance: load.instance,
      });
    },
    { once: true },
  );

  document.body.append(frame);
}

function stop(instance: string, reason: string) {
  const { running } = state;

  if (running?.instance !== instance) {
    tell({
      v: 1,
      type: "stopped",
      instance,
    });

    return;
  }

  running.app.postMessage(
    encodeMessage({
      v: 1,
      type: "stop",
      reason,
    }),
  );

  clearTimeout(running.timer);

  running.timer = setTimeout(() => {
    finish(running);
  }, stopLimit);
}

function fromSite(data: unknown) {
  const parsed = siteSchema.safeParse(data);

  if (!parsed.success) {
    return;
  }

  const message = parsed.data;

  switch (message.type) {
    case "load": {
      void start(message);
      break;
    }

    case "stop": {
      stop(message.instance, message.reason);
      break;
    }

    case "to-app": {
      if (state.running?.instance === message.instance) {
        state.running.app.postMessage(encodeMessage(decodeSystemMessage(message.message)));
      }

      break;
    }
  }
}

addEventListener("message", (event) => {
  const [port] = event.ports;

  const isFromSite = event.origin === site && event.source === parent;

  if (!isFromSite || !port || state.site || event.data !== "connect") {
    return;
  }

  state.site = port;

  port.addEventListener("message", (message) => {
    try {
      fromSite(message.data);
    } catch {
      tell({
        v: 1,
        type: "failed",
        instance: state.running?.instance ?? "unknown",
        error: "INVALID_MESSAGE",
      });
    }
  });

  port.start();
});

parent.postMessage("runner-ready", site);
