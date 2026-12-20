import type { Load } from "./protocol.ts";

const closing = "</script";

function inline(code: string) {
  return code.replaceAll(closing, String.raw`<\/script`);
}

const wasmHost = `
const bytes = Uint8Array.fromBase64(MODULE);
const port = await new Promise((resolve) => {
  addEventListener("message", (event) => {
    if (event.source === parent && event.data === "connect" && event.ports[0]) resolve(event.ports[0]);
  });
});
const encoder = new TextEncoder();
const decoder = new TextDecoder();
let exports;
const { instance } = await WebAssembly.instantiate(bytes, {
  env: {
    send(pointer, length) {
      port.postMessage(decoder.decode(new Uint8Array(exports.memory.buffer, pointer, length)));
    },
  },
});
exports = instance.exports;
port.addEventListener("message", (event) => {
  if (typeof event.data !== "string") return;
  const data = encoder.encode(event.data);
  const pointer = exports.alloc(data.length);
  new Uint8Array(exports.memory.buffer, pointer, data.length).set(data);
  exports.receive(pointer, data.length);
});
port.start();
`;

export function documentFor(load: Pick<Load, "format" | "bytes">) {
  if (load.format === "html") {
    return new TextDecoder().decode(load.bytes);
  }

  const head = '<!doctype html><html lang="en"><meta charset="utf-8"><body>';

  if (load.format === "js") {
    return `${head}<script type="module">${inline(new TextDecoder().decode(load.bytes))}</script>`;
  }

  const module = JSON.stringify(load.bytes.toBase64());

  return `${head}<script type="module">const MODULE = ${module};${inline(wasmHost)}</script>`;
}
