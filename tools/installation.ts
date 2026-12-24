import { decode, type Files } from "~/lib/runtime/core";
import { install, archiveOnly, parseDefinition, type Lock } from "~/lib/runtime/pkgm";
import { distroCommands, distroPrograms } from "~/lib/commands";
import { implemented, makePlan, runtimeRoot } from "~/lib/runtime/distro";
import { kernelCalls } from "~/lib/runtime/router";
import { browserServices } from "~/boot/platform";
import { appHost } from "~/lib/runtime/apps";
import { compiler } from "@tools/executables";

export async function installation(lock: Lock, archive: Files, os: Files) {
  const { artifacts } = await install(lock, archive, archiveOnly);
  const builder = compiler();
  const isBuild = lock.kind === "build";
  const commands = distroCommands().keys().toArray();

  function source(path: string) {
    const bytes = os.get(path);

    if (!bytes) {
      throw new Error(`NOT_FOUND: ${path}`);
    }

    return decode(bytes);
  }

  const plan = makePlan({
    commands,
    programs: distroPrograms().keys().toArray(),
    terminals: !isBuild,
    watchdog: source("/etc/watchdog.toml"),
    layout: source("/etc/layout.toml"),
    packages: lock.packages,
    services: {
      ...implemented(kernelCalls, "kernel"),
      ...(!isBuild && browserServices),
    },
    definition: (name) => parseDefinition(name, source(`/share/interfaces/${name}.toml`)),
  });

  await builder.library(lock, artifacts);
  const command = await builder.entry(`${runtimeRoot}/command.ts`);

  await builder.program(plan.kernel.path);

  if (!isBuild) {
    await builder.program(appHost);
  }

  await Promise.all(
    plan.programs.map(async (item) =>
      builder.program(item.path, item.kind === "command" ? command : undefined),
    ),
  );

  return {
    plan,
    artifacts,
    archive: builder.archive(),
    records: builder.records,
  };
}
