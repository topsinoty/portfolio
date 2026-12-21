import { serveHost } from "~/boot/compartment";

function heap() {
  if ("memory" in performance) {
    const { memory } = performance;

    if (
      memory &&
      typeof memory === "object" &&
      "usedJSHeapSize" in memory &&
      typeof memory.usedJSHeapSize === "number"
    ) {
      return memory.usedJSHeapSize;
    }
  }

  return undefined;
}

addEventListener(
  "message",
  (event: MessageEvent<unknown>) => {
    const [port] = event.ports;

    if (port && (event.origin === "" || event.origin === location.origin)) {
      serveHost(port, heap);
    }
  },
  { once: true },
);
