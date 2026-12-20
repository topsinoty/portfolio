import { decode, type Files } from "../../packages/core/src/index.ts";
import { install, archiveOnly, parseDefinition, type Lock } from "../../packages/pkgm/src/index.ts";
import { distributionCommands } from "../../os/usr/lib/commands/index.ts";
import {
  base,
  desktop,
  essential,
  workstation,
  makePlan,
  runtimeRoot,
} from "../../os/usr/lib/runtime/distribution.ts";
import { compiler } from "./executables.ts";

export async function installation(lock: Lock, archive: Files, os: Files) {
  const { files, artifacts } = await install(lock, archive, archiveOnly);
  const builder = compiler();
  const isBuild = lock.kind === "build";
  const bindings = distributionCommands().keys().toArray();

  const commands = isBuild
    ? bindings.filter((item) => ["build", "check", "verify"].includes(item.name))
    : bindings;

  function source(path: string) {
    const bytes = os.get(path);

    if (!bytes) {
      throw new Error(`NOT_FOUND: ${path}`);
    }

    return decode(bytes);
  }

  const plan = makePlan({
    commands,
    system: source("/etc/os.toml"),
    packages: lock.packages,
    components: isBuild ? base : desktop,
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

  await builder.program(plan.kernel.path);

  await Promise.all(
    plan.programs.map(async (item) => {
      await builder.program(item.path, item.kind === "command" ? command : undefined, item.globals);
    }),
  );

  return {
    plan,
    files,
    artifacts,
    archive: builder.archive(),
    records: builder.records,
  };
}
