import { decode, type Files } from "../../../packages/core/src/index.ts";
import {
  install,
  archiveOnly,
  parseDefinition,
  type Lock,
} from "../../../packages/pkgm/src/index.ts";
import { distroCommands } from "../../usr/lib/commands/index.ts";
import type { Binding } from "../../../packages/shell/src/index.ts";
import {
  base,
  desktop,
  essential,
  workstation,
  makePlan,
  runtimeRoot,
} from "../../usr/lib/runtime/distro.ts";
import { compiler } from "../../../packages/pkgm/node/index.ts";

export async function installation(
  lock: Lock,
  archive: Files,
  os: Files,
  isWanted: (command: Binding) => boolean = () => true,
) {
  const { files, artifacts } = await install(lock, archive, archiveOnly);
  const builder = compiler();
  const isBuild = lock.kind === "build";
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
