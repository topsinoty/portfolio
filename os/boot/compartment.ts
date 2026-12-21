import "ses";
import * as z from "zod/mini";
import { entrySchema } from "~/boot/schema";
import { link, type Pulse } from "@packages/core";
import type { Host, Image } from "~/usr/lib/runtime/executable";

const { lockdown } = globalThis;

lockdown({ reporting: "none" });
const compartmentClass = z.custom<typeof Compartment>((value) => typeof value === "function");

const runtime = z.object({ Compartment: compartmentClass }).parse(globalThis);
const { harden } = globalThis;

function grants(isKernel: boolean, permissions: ReadonlyArray<string> = []) {
  const subtle = { digest: crypto.subtle.digest.bind(crypto.subtle) };

  const globals = {
    TextEncoder,
    TextDecoder,
    AbortController,
    AbortSignal,
    MessageChannel,
    MessagePort,
    Event,
    EventTarget,
    DOMException,
    Intl,
    ...((isKernel || permissions.includes("clock")) && { Date }),
    ...(permissions.includes("math") && { Math }),
    atob: atob.bind(globalThis),
    btoa: btoa.bind(globalThis),
    structuredClone: structuredClone.bind(globalThis),
    queueMicrotask: queueMicrotask.bind(globalThis),
    crypto: {
      subtle,
      ...(permissions.includes("uuid") && { randomUUID: crypto.randomUUID.bind(crypto) }),
    },
    ...((isKernel || permissions.includes("wasm")) && {
      WebAssembly,
      FinalizationRegistry,
    }),
    ...(isKernel && {
      setTimeout: setTimeout.bind(globalThis),
      clearTimeout: clearTimeout.bind(globalThis),
    }),
  };

  return harden(globals);
}

function instantiate(pid: number, image: Image) {
  const { modules } = image;
  const size = modules.values().reduce((total, item) => total + item.size, 0);

  const compartment = new runtime.Compartment({
    __options__: true,
    name: String(pid),
    importNowHook(name) {
      const loaded = modules.get(name);

      if (!loaded) {
        throw new Error("UNKNOWN_MODULE");
      }

      return { source: loaded.source };
    },
    resolveHook(name, from) {
      if (!image.modules.get(from)?.source.imports.includes(name) || !modules.has(name)) {
        throw new Error("UNDECLARED_DEPENDENCY");
      }

      return name;
    },
  });

  Object.assign(compartment.globalThis, grants(pid === 1, image.grants));
  const entry = entrySchema.parse(compartment.importNow(image.entry));
  const target: unknown = image.target ? compartment.importNow(image.target) : undefined;

  return {
    size,
    entry,
    target,
  };
}

export function serveHost(port: MessagePort, heap: () => number | undefined) {
  const live = new Map<number, number>();
  const channel = link(port);

  channel.expose<Host>({
    start(pid, image, process, services) {
      if (live.has(pid)) {
        throw new Error("DUPLICATE_PROCESS");
      }

      const { entry, size, target } = instantiate(pid, image);

      entry.start(process, services, target);
      live.set(pid, size);
    },
    release(pid) {
      live.delete(pid);
    },
    ping(): Pulse {
      const used = heap();
      const resident = live.values().reduce((sum, size) => sum + size, 0);

      return {
        resident,
        ...(used !== undefined && { heap: used }),
      };
    },
  });
}
