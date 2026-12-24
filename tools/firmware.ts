import { canonicalBytes } from "~/lib/runtime/core";
import { moduleUrl } from "~/lib/runtime/executable";
import type { installation } from "@tools/installation";
import { bundle } from "@tools/pkgm";

export async function firmware(
  os: Map<string, Uint8Array>,
  system?: Awaited<ReturnType<typeof installation>>,
) {
  const payload = new Map<string, Uint8Array>();

  if (system) {
    const host = await bundle("os/lib/host/entry.ts");

    const runtime = canonicalBytes({
      plan: system.plan,
      archive: system.archive,
    });

    payload.set("/boot.js", await bundle("os/boot/boot.ts"));
    payload.set("/_hosts/host.js", host);
    payload.set("/_runtime.json", runtime);

    for (const [label, bytes] of system.records) {
      payload.set(moduleUrl(label), bytes);
    }
  }

  const entry = await bundle("os/srv/site/entry.ts");

  os.set("/srv/site/assets/system-entry.js", entry);

  return payload;
}
