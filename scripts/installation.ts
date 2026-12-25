import type { Files } from "~/lib/runtime/core";
import { install, archiveOnly, type Lock } from "~/lib/runtime/pkgm";
import { runtimeRoot } from "~/lib/runtime/distro";
import { firstBootInstalls, systemPlan, type Offered } from "~/lib/runtime/system";
import { appHost } from "~/lib/runtime/executable";
import { compiler } from "@scripts/executables";

export async function installation(lock: Lock, archive: Files, os: Files, offered: Offered) {
  const { artifacts } = await install(lock, archive, archiveOnly);
  const builder = compiler();
  const isBuild = lock.kind === "build";

  const plan = systemPlan(os, lock, offered);
  const installs = firstBootInstalls(os, lock);

  await builder.library(lock, artifacts, new Set(installs.map(({ id }) => id)));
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

  return { plan, artifacts, archive: builder.archive(), records: builder.records };
}
