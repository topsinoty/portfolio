import { state } from "~/usr/lib/command/schema";
import { invoke } from "~/usr/lib/program";
import type { Invocation } from "~/usr/lib/command/types";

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

  print("PID\tPPID\tSTATE\tCOMMAND");

  for (const item of data.processes) {
    print([String(item.pid), String(item.parentPid), item.state, item.name].join("\t"));
  }
}
