import { link } from "~/lib/runtime/core/port";
import type { API } from "~/lib/runtime/core";

export type DriverTable = Readonly<Record<string, API<object>>>;

export function drivers(table: DriverTable) {
  const known = new Map(Object.entries(table));

  return (name: string) => {
    const target = known.get(name);

    if (target === undefined) {
      throw new Error(`UNKNOWN_DRIVER: ${name}`);
    }

    const { port1, port2 } = new MessageChannel();

    link(port1).expose(target);

    return port2;
  };
}
