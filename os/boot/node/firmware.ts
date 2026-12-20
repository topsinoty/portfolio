import { canonicalBytes, sha256 } from "../../../packages/core/src/index.ts";
import type { installation } from "./installation.ts";
import { bundle } from "../../../packages/pkgm/node/index.ts";

export async function firmware(
  os: Map<string, Uint8Array>,
  system?: Awaited<ReturnType<typeof installation>>,
) {
  const payload = new Map<string, Uint8Array>();
  let integrity = "";

  if (system) {
    const boot = await bundle("os/boot/boot.ts");
    const host = await bundle("os/boot/host.ts");
    const digest = await sha256(host);

    integrity = `sha256-${Uint8Array.fromHex(await sha256(boot)).toBase64()}`;
    payload.set("/boot.js", boot);
    payload.set(`/_hosts/${digest}.js`, host);

    payload.set(
      "/_runtime.json",
      canonicalBytes({
        host: digest,
        plan: system.plan,
        archive: system.archive,
      }),
    );

    for (const [hash, bytes] of system.records) {
      payload.set(`/_modules/${hash}`, bytes);
    }

    for (const [hash, bytes] of system.artifacts) {
      payload.set(`/_packages/${hash}`, bytes);
    }

    for (const [path, bytes] of system.files) {
      os.set(path, bytes);
    }
  }

  const entry = await bundle("os/srv/site/entry.ts", {
    define: { bootIntegrity: JSON.stringify(integrity) },
  });

  os.set("/srv/site/assets/system-entry.js", entry);

  return payload;
}
