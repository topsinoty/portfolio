import type { Command, Binding } from "~/lib/command";
import * as distro from "~/bin";
import * as helpers from "~/libexec";

function directory(path: string, commands: Readonly<Record<string, Command>>) {
  return new Map(
    Object.values(commands).map(({ spec, run }): [Binding, Command] => [
      {
        ...spec,
        path: `${path}/${spec.name}.ts`,
        package: "distro",
      },
      {
        spec,
        run,
      },
    ]),
  );
}

export function distroCommands() {
  return directory("/bin", distro);
}

export function distroPrograms() {
  return directory("/libexec", helpers);
}
