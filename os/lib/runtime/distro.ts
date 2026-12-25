import type { Distro } from "~/lib/runtime/types";
import type { Binding } from "~/lib/command";
import type { Registration } from "~/lib/runtime/kernel";
import { normalize } from "~/lib/runtime/core";
import { shellDefinition } from "~/lib/runtime/sh";
import { watchPolicy } from "~/lib/runtime/policy";
import { plan } from "~/lib/runtime/plan";
import { service } from "~/lib/runtime/schema";
import { parse as parseToml } from "smol-toml";
import * as z from "zod/mini";

const layoutFile = z.object({
  root: z.string(),
  user: z.string(),
  config_dir: z.string(),
  state_dir: z.string(),
  apps_dir: z.string(),
});

function layoutOf(text: string) {
  const file = layoutFile.parse(parseToml(text));

  return {
    root: file.root,
    user: file.user,
    configDir: file.config_dir,
    stateDir: file.state_dir,
    appsDir: file.apps_dir,
  };
}

export function implemented(calls: Readonly<Record<string, unknown>>, provider: string) {
  return Object.fromEntries(Object.keys(calls).map((call) => [call, provider]));
}

function split(call: string) {
  const at = call.lastIndexOf(".");

  return { name: call.slice(0, at), method: call.slice(at + 1) };
}

export const runtimeRoot = "/lib/runtime";

function bindings(folder: string, modules: Distro["bin"]): Array<Binding> {
  return Object.values(modules).map(({ spec }) => ({
    ...spec,
    path: `${folder}/${spec.name}.ts`,
    package: "distro",
  }));
}

function registration(binding: Binding, version: string): Registration {
  return {
    name: normalize(binding.path),
    package: binding.package,
    version,
    kind: "command",
    system: true,
    read: ["/"],
    ...binding.grants,
  };
}

export function makePlan(input: Distro) {
  const layout = layoutOf(input.layout);
  const policyFor = watchPolicy(input.watchdog, layout);
  const accessOf = z.partialRecord(z.string(), service.shape.access).parse(parseToml(input.access));
  const packages = new Map(input.packages.map((item) => [item.id, item]));

  function descriptor(id: string) {
    const item = packages.get(id);

    if (!item) {
      throw new Error(`PACKAGE_NOT_INSTALLED: ${id}`);
    }

    return item;
  }

  const shell = descriptor("shell");
  const byService = Map.groupBy(Object.entries(input.services), ([call]) => split(call).name);
  const offered = new Set(byService.keys());

  function isUsable({ grants }: Binding) {
    return (grants?.uses ?? []).every((name) => offered.has(name));
  }

  const usable = bindings("/bin", input.bin).filter((item) => isUsable(item));

  const commands = usable.map((item) => ({
    ...registration(item, shell.version),
    path: item.path,
    policy: policyFor(item.name),
  }));

  const services = byService
    .entries()
    .map(([name, calls]) => {
      const { version, methods } = input.definition(name);
      const access = accessOf[name];
      const declared = new Set(methods);
      const names = calls.map(([call]) => split(call).method);
      const providers = new Set(calls.map(([, provider]) => provider));
      const undeclared = names.filter((method) => !declared.has(method));

      if (access === undefined || undeclared.length > 0 || providers.size !== 1) {
        throw new Error(`INVALID_SERVICE: ${name} ${undeclared.join(", ")}`);
      }

      return { name, access, version, provider: [...providers].join(""), methods: names };
    })
    .toArray();

  return plan.parse({
    kernel: {
      version: descriptor("kernel").version,
      path: `${runtimeRoot}/kernel/entry.ts`,
      policy: policyFor("kernel"),
    },
    commands: usable,
    programs: [
      ...commands,
      {
        ...shellDefinition(shell.version),
        path: `${runtimeRoot}/shell.ts`,
        ...(shell.memory !== undefined && { memory: shell.memory }),
        policy: policyFor(shell.id),
        terminal: input.terminals,
      },
    ],
    services,
    layout,
  });
}
