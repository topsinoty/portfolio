import * as z from "zod/mini";
import { invoke } from "../../../../packages/kernel/src/index.ts";
import { describe, locate, UsageError } from "../../../../packages/shell/src/index.ts";
import type { Invocation } from "./arguments.ts";

const processInfo = z.object({
  pid: z.number(),
  parentPid: z.number(),
  name: z.string(),
  state: z.string(),
  package: z.string(),
  declaredMemory: z.optional(z.string()),
  measuredBytes: z.optional(z.number()),
});

const mountInfo = z.object({
  path: z.string(),
  source: z.string(),
  writable: z.boolean(),
  exportable: z.boolean(),
});

const state = z.object({
  processes: z.array(processInfo),
  mounts: z.array(mountInfo),
});

const descriptions = z.record(z.string(), z.string());

const bindings = z.array(
  z.object({
    name: z.string(),
    path: z.string(),
    description: z.string(),
    usage: z.string(),
    package: z.string(),
    flags: z._default(descriptions, {}),
    subcommands: z._default(descriptions, {}),
  }),
);

export async function inspect({ context, argument, print, name }: Invocation) {
  const commands = bindings.parse(await invoke(context, "session@1", "inspect"));
  const command = locate(argument(0), commands, context);

  if (!command) {
    throw new UsageError("Unknown command. Type help");
  }

  print(name === "man" ? describe(command) : `${command.path} · ${command.package}`);
}

function memoryFields(item: z.infer<typeof processInfo>) {
  return [
    item.measuredBytes === undefined ? "unavailable" : `${String(item.measuredBytes)} B`,
    item.declaredMemory ?? "unavailable",
  ];
}

export async function status({ context, name, print }: Invocation) {
  const data = state.parse(await invoke(context, "process@1", "snapshot"));

  if (name === "mount") {
    print("PATH\tSOURCE\tACCESS\tELIGIBLE FOR PR");

    for (const mount of data.mounts) {
      print(
        [
          mount.path,
          mount.source,
          mount.writable ? "read/write" : "read-only",
          mount.exportable ? "selected source" : "no",
        ].join("\t"),
      );
    }

    return;
  }

  const isMemory = name === "top";

  print(`PID\tPPID\tSTATE\tCOMMAND${isMemory ? "\tMEASURED\tDECLARED" : ""}`);

  for (const item of data.processes) {
    const fields = [String(item.pid), String(item.parentPid), item.state, item.name];

    if (isMemory) {
      fields.push(...memoryFields(item));
    }

    print(fields.join("\t"));
  }
}
