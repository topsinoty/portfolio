import type { Component, Distro } from "~/usr/lib/runtime/types";
import { shellDefinition } from "~/usr/lib/runtime/sh";
import { commandDefinition } from "~/usr/lib/command";
import { hostPolicy } from "~/usr/lib/runtime/policy";
import { plan } from "~/usr/lib/runtime/plan";

export const base: ReadonlyArray<Component> = [
  {
    name: "fs",
    package: "fs",
    kind: "session",
    server: true,
    driver: "storage",
  },
];

export const desktop: ReadonlyArray<Component> = [
  ...base,
  {
    name: "tty",
    package: "tty",
    kind: "session",
    server: true,
    driver: "terminal",
    uses: ["state@1", "process@1"],
  },
  {
    name: "wm",
    globals: ["uuid"],
    package: "wm",
    kind: "session",
    server: true,
    driver: "display",
    canSpawn: true,
    uses: ["state@1", "process@1"],
  },
  {
    name: "edit",
    package: "web-editor",
    kind: "window",
    driver: "editor",
  },
  {
    name: "preview",
    package: "preview",
    kind: "window",
    driver: "preview",
  },
];

export const essential = {
  "session@1": "kernel",
  "process@1": "kernel",
  "state@1": "kernel",
  "workspace@1": "fs",
  "release@1": "fs",
};

export const workstation = {
  ...essential,
  "site@1": "platform",
};

export const runtimeRoot = "/usr/lib/runtime";

export function makePlan(input: Distro) {
  const policies = hostPolicy(input.system);
  const packages = new Map(input.packages.map((item) => [item.id, item]));

  function descriptor(id: string) {
    const item = packages.get(id);

    if (!item) {
      throw new Error(`PACKAGE_NOT_INSTALLED: ${id}`);
    }

    return item;
  }

  const components = input.components.map((component) => {
    const { version, memory } = descriptor(component.package);

    return {
      ...component,
      version,
      memory,
      path: `${runtimeRoot}/${component.name}.ts`,
      policy: policies.program(component.name),
    };
  });

  const shell = descriptor("shell");

  const commands = input.commands.map((item) => ({
    ...commandDefinition(item, shell.version),
    path: item.path,
    policy: policies.command(item.name),
    ...(item.globals && { globals: item.globals }),
  }));

  const services = Object.entries(input.services).map(([name, provider]) => {
    const { access, version, methods = {} } = input.definition(name);

    return {
      name,
      provider,
      access,
      version,
      methods: Object.keys(methods),
    };
  });

  return plan.parse({
    kernel: {
      version: descriptor("kernel").version,
      path: `${runtimeRoot}/kernel/entry.ts`,
      policy: policies.kernel,
    },
    app: policies.command("app"),
    commands: input.commands,
    programs: [
      ...components,
      ...commands,
      {
        ...shellDefinition(shell.version),
        globals: ["clock", "math"],
        path: `${runtimeRoot}/shell.ts`,
        memory: shell.memory,
        policy: policies.program(shell.id),
        terminal: input.components.some((part) => part.driver === "terminal"),
      },
    ],
    services,
  });
}
