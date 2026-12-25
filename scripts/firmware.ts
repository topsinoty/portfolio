import { canonicalBytes } from "~/lib/runtime/core";
import { moduleUrl } from "~/lib/runtime/executable";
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
    const host = await bundle("os/lib/host/entry.ts");

    const runtime = canonicalBytes({ plan: system.plan, archive: system.archive });

    const shared = new Map(
      Object.entries(system.archive.services).flatMap(
        ([service, label]): Array<[string, string]> =>
          system.records.has(label)
            ? [[`@modules/${service.slice("topsi:".length)}`, `.${moduleUrl(label)}`]]
            : [],
      ),
    );
    const alias = Object.fromEntries([...moduleFiles(), ...shared]);

    payload.set("/boot.js", await bundle("os/boot/boot.ts", { alias, external: ["./_modules/*"] }));
    payload.set("/_hosts/host.js", host);
    payload.set("/_runtime.json", runtime);

    for (const [label, bytes] of system.records) {
      payload.set(moduleUrl(label), bytes);
    }
  }

  const entry = await bundle("os/srv/site/entry.ts");

  os.set("/srv/site/assets/system-entry.js", entry);
  os.set(`/srv/site${installedWorker}`, await bundle("os/boot/installed-entry.ts"));

  return payload;
}
