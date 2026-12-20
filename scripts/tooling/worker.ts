import { parentPort } from "node:worker_threads";
import { serveHost } from "../../os/boot/compartment.ts";

parentPort?.once("message", (port: MessagePort) => {
  serveHost(port, () => process.memoryUsage().heapUsed);
});
