import { readFile } from "node:fs/promises";
import { releaseIdOf as createReleaseId } from "~/lib/runtime/release";
import type { ReleaseOptions, SourceIdentity } from "~/boot/node/release/types";

const lockFiles = [
  "os/var/lib/pkgm/build.lock",
  "os/var/lib/pkgm/boot.lock",
  "pnpm-lock.yaml",
  "Cargo.lock",
];

async function lockEntry(path: string): Promise<readonly [string, Uint8Array]> {
  return [path, await readFile(path)];
}

export async function releaseIdOf(source: SourceIdentity, options: ReleaseOptions) {
  const locks = await Promise.all(lockFiles.map((path) => lockEntry(path)));

  return createReleaseId(source, options, locks, process.version);
}
