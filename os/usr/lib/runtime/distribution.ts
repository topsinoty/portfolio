import type { Registration } from "../../../../packages/kernel/src/index.ts";
import {
  commandDefinition,
  shellDefinition,
  type Binding,
} from "../../../../packages/shell/src/index.ts";
import type { CatalogEntry, Definition } from "../../../../packages/pkgm/src/index.ts";
import { hostPolicy } from "./policy.ts";
import { plan } from "./plan.ts";

type Component = Pick<Binding, "globals"> &
  Pick<Registration, "name" | "package" | "kind"> &
  Partial<Pick<Registration, "read" | "write" | "uses">> &
  Readonly<{ driver?: string; server?: boolean; canSpawn?: boolean; canManage?: boolean }>;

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
  },
  {
    name: "prompt",
    package: "prompt",
    kind: "session",
    server: true,
  },
  {
    name: "picker",
    globals: ["clock"],
    package: "picker",
    kind: "session",
    server: true,
    driver: "picker",
    read: ["/"],
    write: ["/home/visitor/.local/state/picker"],
  },
  {
    name: "wm",
    globals: ["uuid"],
    package: "wm",
    kind: "session",
    server: true,
    driver: "display",
    canSpawn: true,
    canManage: true,
    read: ["/"],
    uses: ["picker@1"],
  },
  {
    name: "edit",
    package: "web-editor",
    kind: "window",
    driver: "editor",
    read: ["/"],
    write: ["/"],
    canSpawn: true,
    uses: ["window@1"],
  },
  {
    name: "preview",
    package: "preview",
    kind: "window",
    driver: "preview",
    uses: ["window@1"],
  },
];

export const essential = {
  "session@1": "kernel",
  "process@1": "kernel",
  "workspace@1": "fs",
  "release@1": "fs",
};

export const workstation = {
  ...essential,
  "window@1": "wm",
  "editor@1": "wm",
  "site@1": "wm",
  "picker@1": "picker",
  "prompt@1": "prompt",
  "desktop@1": "wm",
};

export const runtimeRoot = "/usr/lib/runtime";

type Distribution = Readonly<{
  system: string;
  packages: ReadonlyArray<CatalogEntry>;
  components: ReadonlyArray<Component>;
  commands: ReadonlyArray<Binding>;
  services: Readonly<Record<string, string>>;
  definition: (name: string) => Definition;
}>;

export function makePlan(input: Distribution) {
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
    const { access, version, methods } = input.definition(name);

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
      path: `${runtimeRoot}/kernel.ts`,
      policy: policies.kernel,
    },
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
