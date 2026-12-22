import * as z from "zod/mini";

import type { Command, Binding } from "~/usr/lib/command";
import * as core from "~/bin";
import * as general from "~/usr/bin";
import * as site from "~/usr/local/bin";

export type Action = Readonly<{
  name: string;
  args: ReadonlyArray<string>;
  cwd: string;
}>;
export type ActionResult = Readonly<{
  code: number;
  output?: string;
  error?: string;
}>;
export const actionRequest = z.strictObject({
  name: z.string(),
  args: z.array(z.string()),
  cwd: z._default(z.string(), "/home/visitor"),
});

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

  directory("/bin", core);
  directory("/usr/bin", general);
  directory("/usr/local/bin", site);

  return entries;
}
