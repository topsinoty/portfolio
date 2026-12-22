import { canonicalBytes, fingerprint, sha256 } from "~/usr/lib/runtime/core";
import type { installation } from "~/boot/node/installation";
import { bundle } from "~/boot/node/pkgm";

export async function firmware(
  os: Map<string, Uint8Array>,
  system?: Awaited<ReturnType<typeof installation>>,
) {
  const payload = new Map<string, Uint8Array>();
  let integrity = "";

  if (system) {
    const host = await bundle("os/boot/host.ts");
    const digest = await sha256(host);

    const runtime = canonicalBytes({
      host: digest,
      plan: system.plan,
      archive: system.archive,
    });

    const boot = await bundle("os/boot/boot.ts", {
      define: { runtimeFingerprint: JSON.stringify(await fingerprint(runtime)) },
    });

    integrity = `sha256-${Uint8Array.fromHex(await sha256(boot)).toBase64()}`;
    payload.set("/boot.js", boot);
    payload.set("/build-worker.js", await bundle("os/usr/lib/site/build/worker.ts"));

    payload.set(
      "/compile-worker.js",
      await bundle("os/usr/lib/runtime/compile-worker.ts", {
        define: { "process.env.BABEL_TYPES_8_BREAKING": "false" },
      }),
    );

    payload.set(`/_hosts/${digest}.js`, host);
    payload.set("/_runtime.json", runtime);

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
