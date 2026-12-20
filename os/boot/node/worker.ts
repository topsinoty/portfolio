import { parentPort } from "node:worker_threads";
import { serveHost } from "../compartment.ts";

parentPort?.once("message", (port: MessagePort) => {
  serveHost(port, () => process.memoryUsage().heapUsed);
});
