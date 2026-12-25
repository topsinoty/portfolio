import { decode, type Files } from "~/lib/runtime/core";
import { parseMetadata, type Lock } from "~/lib/runtime/pkgm";
import { bootInstalls } from "~/lib/runtime/installed";
import { parse } from "smol-toml";
import * as bin from "~/bin";
import { implemented, makePlan } from "~/lib/runtime/distro";
import { kernelCalls, sessionCalls } from "~/lib/runtime/router";

export type Offered = Readonly<Record<string, string>>;

function text(os: Files, path: string) {
  const bytes = os.get(path);

  if (!bytes) {
    throw new Error(`NOT_FOUND: ${path}`);
  }

  return decode(bytes);
}

export function firstBootInstalls(os: Files, lock: Lock) {
  const packages = parseMetadata("packages", parse(text(os, "/etc/packages.toml")));

  return lock.kind === "build" ? [] : bootInstalls(lock, packages);
}

export function systemPlan(os: Files, lock: Lock, offered: Offered) {
  const isBuild = lock.kind === "build";
  const source = (path: string) => text(os, path);

  return makePlan({
    bin,
    terminals: !isBuild,
    watchdog: source("/etc/watchdog.toml"),
    layout: source("/etc/layout.toml"),
    access: source("/etc/access.toml"),
    packages: lock.packages,
    services: {
      ...implemented(kernelCalls, "kernel"),
      ...(!isBuild && implemented(sessionCalls, "kernel")),
      ...offered,
    },
    definition: (name) =>
      parseMetadata("definition", { contract: name, wit: source(`/share/interfaces/${name}.wit`) }),
  });
}
