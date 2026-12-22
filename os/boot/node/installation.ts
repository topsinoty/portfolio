import { decode, type Files } from "~/usr/lib/runtime/core";
import { install, archiveOnly, parseDefinition, type Lock } from "~/usr/lib/runtime/pkgm";
import { distroCommands } from "~/usr/lib/commands";
import type { Binding } from "~/usr/lib/command";
import {
  base,
  desktop,
  essential,
  workstation,
  makePlan,
  runtimeRoot,
} from "~/usr/lib/runtime/distro";
import { compiler } from "~/boot/node/executables";

export async function installation(
  lock: Lock,
  archive: Files,
  os: Files,
  isWanted: (command: Binding) => boolean = () => true,
) {
  const { files, artifacts } = await install(lock, archive, archiveOnly);
  const builder = compiler();
  const isBuild = lock.kind === "build";
  const components = isBuild ? base : desktop;
  const commands = distroCommands().keys().filter(isWanted).toArray();

  function source(path: string) {
    const bytes = os.get(path);

    if (!bytes) {
      throw new Error(`NOT_FOUND: ${path}`);
    }

    return decode(bytes);
  }

  const plan = makePlan({
    commands,
    components,
    system: source("/etc/os.toml"),
    packages: lock.packages,
    services: isBuild
      ? {
          ...essential,
          "site@1": "platform",
        }
      : workstation,
    definition: (name) => parseDefinition(name, source(`/usr/share/interfaces/${name}.toml`)),
  });

  await builder.library(lock, artifacts);
  const command = await builder.entry(`${runtimeRoot}/command.ts`);
  const app = await builder.entry(`${runtimeRoot}/app.ts`);

  await builder.program(plan.kernel.path);

  await Promise.all(
    plan.programs.map(async (item) => {
      if (components.some((part) => part.provides !== undefined && part.name === item.name)) {
        await builder.serve(item.path, item.package);

        return;
      }

      await builder.program(item.path, item.kind === "command" ? command : undefined);
    }),
  );

  return {
    plan,
    files,
    artifacts,
    archive: builder.archive({ app }),
    records: builder.records,
  };
}
