import { entrySchema } from "~/boot/schema";
import type { Pulse } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import type { Host } from "~/usr/lib/runtime/executable";

export function serveHost(port: MessagePort, heap: () => number | undefined) {
  const live = new Map<number, number>();
  const channel = link(port);

  channel.expose<Host>({
    async start(pid, image, process, services) {
      if (live.has(pid)) {
        throw new Error("DUPLICATE_PROCESS");
      }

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
