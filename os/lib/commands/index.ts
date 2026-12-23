import type { Command, Binding } from "~/lib/command";
import * as distro from "~/bin";

export function distroCommands() {
  const entries = new Map<Binding, Command>();

  function directory(path: string, commands: Readonly<Record<string, Command>>) {
    for (const command of Object.values(commands)) {
      const { spec } = command;

      entries.set(
        {
          ...spec,
          path: `${path}/${spec.name}.ts`,
          package: "distro",
        },
        command,
      );
    }
  }

  directory("/bin", distro);

  return entries;
}
