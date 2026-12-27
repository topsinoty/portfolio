import { parentPort } from "node:worker_threads";
import { serveDomain } from "~/boot/platform/domain";

const port = parentPort;

if (port) {
  serveDomain({
    post: (message) => {
      port.postMessage(message);
    },
    listen: (handler) => {
      port.on("message", handler);
    },
  });
}
