import * as z from "zod/mini";
import { installedPrefix, installedWorker } from "~/boot/installed";
import type { Running } from "~/boot/types";

const asked = z.object({ label: z.string() });

export type Modules = Readonly<{
  text(label: string): Promise<Uint8Array>;
  label(name: string): string;
}>;

export async function installedModules(modules: Modules, undo: Running["undo"]) {
  const { serviceWorker } = navigator;

  function answer(event: MessageEvent) {
    const { label } = asked.parse(event.data);
    const [port] = event.ports;

    void (async () => {
      const bytes = await modules.text(label);

      port?.postMessage(bytes);
    })();
  }

  serviceWorker.addEventListener("message", answer);
  undo.push(() => {
    serviceWorker.removeEventListener("message", answer);
  });

  const controlled = Promise.withResolvers<undefined>();

  serviceWorker.addEventListener(
    "controllerchange",
    () => {
      controlled.resolve(undefined);
    },
    { once: true },
  );

  await serviceWorker.register(installedWorker, { type: "module", scope: "/" });

  if (!serviceWorker.controller) {
    await controlled.promise;
  }

  return async (name: string): Promise<unknown> => {
    const namespace: unknown = await import(`${installedPrefix}${modules.label(name)}`);

    return namespace;
  };
}
