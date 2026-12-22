import { helloSchema } from "~/usr/lib/runtime/preview/schema";

const site = document.documentElement.dataset["site"] ?? "";

async function controlled() {
  const { serviceWorker } = navigator;

  await serviceWorker.register(`/sw.js?site=${encodeURIComponent(site)}`, { scope: "/" });

  if (serviceWorker.controller) {
    return serviceWorker.controller;
  }

  const { promise, resolve } = Promise.withResolvers<undefined>();

  serviceWorker.addEventListener(
    "controllerchange",
    () => {
      resolve(undefined);
    },
    { once: true },
  );

  await promise;

  return controllerOf(serviceWorker);
}

function controllerOf(container: ServiceWorkerContainer) {
  const { controller } = container;

  if (!controller) {
    throw new Error("The preview worker did not take control");
  }

  return controller;
}

function connect(port: MessagePort, worker: ServiceWorker) {
  port.addEventListener("message", (event) => {
    const [reply] = event.ports;

    if (reply) {
      worker.postMessage(event.data, [reply]);
    }
  });

  port.start();
}

const worker = await controlled();

addEventListener("message", (event) => {
  const [port] = event.ports;
  const isConnect = event.data === "connect";

  if (isConnect && port && event.origin === site && event.source === parent) {
    connect(port, worker);
  }
});

parent.postMessage(helloSchema.parse({ type: "ready" }), site);
