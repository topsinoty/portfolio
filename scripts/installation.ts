import type { Files } from "~/lib/runtime/core";
import { install, archiveOnly, type Lock } from "~/lib/runtime/pkgm";
import { firstBootInstalls, systemEntries, systemPlan, type Offered } from "~/lib/runtime/system";
import { archiveSystem } from "@scripts/executables";

export async function installation(lock: Lock, archive: Files, os: Files, offered: Offered) {
  const { artifacts } = await install(lock, archive, archiveOnly);
  const plan = systemPlan(os, lock, offered);
  const apps = new Set(firstBootInstalls(os, lock).map(({ id }) => id));
  const packages = lock.packages.filter(({ id }) => !apps.has(id));
  const system = await archiveSystem({ ...lock, packages }, artifacts, systemEntries(plan, lock));

  return { plan, artifacts, ...system };
}
