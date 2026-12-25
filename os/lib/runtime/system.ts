import { decode, type Files } from "~/lib/runtime/core";
import { parseMetadata, type Lock } from "~/lib/runtime/pkgm";
import { bootInstalls } from "~/lib/runtime/installed";
import { parse } from "smol-toml";
import * as bin from "~/bin";
import { implemented, makePlan, runtimeRoot } from "~/lib/runtime/distro";
import { appHost } from "~/lib/runtime/executable";
import type { Plan } from "~/lib/runtime/types";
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

export function systemEntries(plan: Plan, lock: Lock) {
  const command = `${runtimeRoot}/command.ts`;

  return [
    { path: "/lib/host/index.ts", library: "~/lib/host" },
    { path: "/lib/command/index.ts", library: "~/lib/command" },
    { path: command },
    { path: plan.kernel.path, program: true },
    ...(lock.kind === "build" ? [] : [{ path: appHost, program: true }]),
    ...plan.programs.map((item) => ({
      path: item.path,
      program: true,
      ...(item.kind === "command" && { adapter: command }),
    })),
  ];
}
