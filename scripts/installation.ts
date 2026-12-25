import { decode, type Files } from "~/lib/runtime/core";
import { install, archiveOnly, parseMetadata, type Lock } from "~/lib/runtime/pkgm";
import * as bin from "~/bin";
import { implemented, makePlan, runtimeRoot } from "~/lib/runtime/distro";
import { kernelCalls, sessionCalls } from "~/lib/runtime/router";
import { displayServices } from "~/boot/drivers/display";
import { networkServices } from "~/boot/drivers/network";
import { appHost } from "~/lib/runtime/executable";
import { parse } from "smol-toml";
import { bootInstalls } from "~/lib/runtime/installed";
import { compiler } from "@scripts/executables";

export async function installation(lock: Lock, archive: Files, os: Files) {
  const { artifacts } = await install(lock, archive, archiveOnly);
  const builder = compiler();
  const isBuild = lock.kind === "build";

  function source(path: string) {
    const bytes = os.get(path);

    if (!bytes) {
      throw new Error(`NOT_FOUND: ${path}`);
    }

    return decode(bytes);
  }

  const plan = makePlan({
    bin,
    terminals: !isBuild,
    watchdog: source("/etc/watchdog.toml"),
    layout: source("/etc/layout.toml"),
    access: source("/etc/access.toml"),
    packages: lock.packages,
    services: {
      ...implemented(kernelCalls, "kernel"),
      ...(!isBuild && {
        ...implemented(sessionCalls, "kernel"),
        ...displayServices,
        ...networkServices,
      }),
    },
    definition: (name) =>
      parseMetadata("definition", { contract: name, wit: source(`/share/interfaces/${name}.wit`) }),
  });

  const packages = parseMetadata("packages", parse(source("/etc/packages.toml")));
  const installs = isBuild ? [] : bootInstalls(lock, packages);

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
