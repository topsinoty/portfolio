import type { Link } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import type { Platform } from "~/lib/runtime/ports";

type Answer = (...parameters: Array<unknown>) => unknown;

export type Driver = Readonly<Record<string, Answer>>;

export function driverLinks(platform: Link<Platform>) {
  const opened = new Map<string, Promise<Link<Driver>>>();

  async function open(name: string) {
    return link<Driver>(await platform.call("driver", name, 1));
  }

  return (name: string) => {
    const known = opened.get(name) ?? open(name);

    opened.set(name, known);

    return known;
  };
}
