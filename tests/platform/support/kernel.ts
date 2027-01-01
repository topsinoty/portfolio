import { componentize } from "componentize-qjs";
import * as z from "zod/mini";
import { operations, script } from "~/boot/platform/calls";
import type { Host } from "~/boot/platform/platform";
import { witPath } from "./worlds.ts";

const glue = z.object({
  start: z.custom<(imports: Record<string, unknown>, pause: () => undefined) => Promise<unknown>>(
    (value) => typeof value === "function",
  ),
});

type ComponentHost = Pick<Host, "bundles" | "names" | "transpile">;

function methods(host: ComponentHost, service: string) {
  const found = Object.values(host.bundles).find((bundle) => bundle.service === service);

  if (!found) {
    throw new Error(`Missing ${service}`);
  }
  const model = { shapes: found.shapes, names: host.names };

  return operations(model).map((operation) => script(model, operation));
}

export async function alternateKernel(host: ComponentHost) {
  const kernel = methods(host, "os.kernel#Kernel");
  const process = methods(host, "os.process#Process");
  const { component } = await componentize({
    jsSource: `
      let handedOver = false;
      const stubs = (names) => Object.fromEntries(names.map((name) => [name, () => {
        throw new Error(\`Unexpected call to \${name}\`);
      }]));
      export const kernel = {
        ...stubs(${JSON.stringify(kernel)}),
        initialize(epoch) {
          if (handedOver || epoch.id !== "epoch-b09" || epoch.init !== "journal" ||
            epoch.arguments.length !== 2 || epoch.arguments[0] !== "" || epoch.arguments[1] !== "sentinel" ||
            epoch.seeds.length !== 1 || epoch.seeds[0].module !== "journal" ||
            epoch.seeds[0].image.profile !== "browser-component" || epoch.seeds[0].image.contents[1] !== 97 ||
            epoch.seeds[0].needs[0]?.action !== "Origin" || epoch.seeds[0].serves[0] !== "os.journal#Journal" ||
            epoch.capacity.threads <= epoch.capacity.controlThreads) {
            throw new Error("Wrong or repeated handover");
          }
          handedOver = true;
        },
        run() { return handedOver; },
      };
      export const process = stubs(${JSON.stringify(process)});
    `,
    witPath,
    world: "test:worlds/kernel",
    stubWasi: true,
    sync: true,
    optSize: true,
  });
  const source = await host.transpile(component);
  const url = `data:text/javascript;base64,${new TextEncoder().encode(source).toBase64()}`;
  const built = glue.parse(await import(url));

  return {
    start: async (imports: Record<string, unknown>) =>
      built.start(
        {
          ...imports,
          "os:program/program": {
            run() {
              throw new Error("The Initialize fixture has no Program provider");
            },
          },
        },
        () => undefined,
      ),
  };
}
