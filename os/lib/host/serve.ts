import * as z from "zod/mini";
import type { Pulse } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import type { Host, Start } from "~/lib/runtime/executable";

const entrySchema = z.object({
  start: z.custom<Start>((value) => typeof value === "function"),
});

export function serveHost(port: MessagePort, heap: () => number | undefined) {
  const live = new Map<number, number>();
  const channel = link(port);

  channel.expose<Host>({
    async start(pid, image, process, services) {
      live.set(pid, image.size);

      try {
        const entry = entrySchema.parse(await import(image.entry));

        const target: unknown = image.target === undefined ? undefined : await import(image.target);

        entry.start(process, services, target);
      } catch (error) {
        live.delete(pid);
        throw error;
      }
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
