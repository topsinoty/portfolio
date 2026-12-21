import { type processInfo, state, bindings } from "~/usr/lib/command/schema";
import type * as z from "zod/mini";
import { invoke } from "~/usr/lib/program";
import { create } from "@packages/shell";
import { UsageError } from "~/usr/lib/command/program";
import type { Invocation } from "~/usr/lib/command/types";

export async function inspect({ context, argument, print, name }: Invocation) {
  const commands = bindings.parse(await invoke(context, "session@1", "inspect"));

  const shell = create({
    cwd: context.cwd,
    env: context.env,
    bindings: commands,
  });

  const located = shell
    .step({ locate: { name: argument(0) } })
    .flatMap((effect) =>
      typeof effect === "object" && "located" in effect ? [effect.located] : [],
    );

  const [found] = located;
  const command = found?.binding;

  if (!found || !command) {
    throw new UsageError("Unknown command. Type help");
  }

  print(name === "man" ? found.manual : `${command.path} · ${command.package}`);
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
