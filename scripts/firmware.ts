import { moduleUrl, modulesFolder } from "~/lib/runtime/layout";
import { runtimeFiles } from "~/lib/runtime/release";
import type { installation } from "@scripts/installation";
import { bundle } from "@scripts/pkgm";
import { moduleFiles } from "@scripts/pkgm/modules";
import { installedWorker } from "~/boot/installed";

export async function firmware(
  os: Map<string, Uint8Array>,
  system?: Awaited<ReturnType<typeof installation>>,
) {
  const payload = new Map<string, Uint8Array>();

  if (system) {
    const shared = new Map(
      Object.entries(system.archive.services).flatMap(
        ([service, label]): Array<[string, string]> =>
          system.records.has(label)
            ? [[`@modules/${service.slice("topsi:".length)}`, `.${moduleUrl(label)}`]]
            : [],
      ),
    );
    const alias = Object.fromEntries([...moduleFiles(), ...shared]);
    const files = runtimeFiles({
      boot: await bundle("os/boot/boot.ts", { alias, external: [`.${modulesFolder}/*`] }),
      host: await bundle("os/lib/host/entry.ts"),
      plan: system.plan,
      archive: system.archive,
      records: system.records,
    });

    for (const [path, bytes] of files) {
      payload.set(path, bytes);
    }
  }

  const entry = await bundle("os/srv/site/entry.ts");

  os.set("/srv/site/assets/system-entry.js", entry);
  os.set(`/srv/site${installedWorker}`, await bundle("os/boot/installed-entry.ts"));

  return payload;
}
