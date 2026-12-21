import { parentPort } from "node:worker_threads";
import { serveHost } from "~/boot/compartment";

parentPort?.once("message", (port: MessagePort) => {
  serveHost(port, () => process.memoryUsage().heapUsed);
});
