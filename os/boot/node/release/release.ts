import { readFile } from "node:fs/promises";
import { create } from "@packages/release/build/index.js";
import type { ReleaseOptions, SourceIdentity } from "./types.ts";

const lockFiles = ["os/etc/build.lock", "os/etc/packages.lock", "pnpm-lock.yaml", "Cargo.lock"];

async function lockEntry(path: string): Promise<readonly [string, Uint8Array]> {
  return [path, await readFile(path)];
}

export async function releaseIdOf(source: SourceIdentity, options: ReleaseOptions) {
  const locks = await Promise.all(lockFiles.map((path) => lockEntry(path)));

  const [e] = create({}).step({ releaseId: { source, options, node: process.version, locks: locks.map(([path, bytes]) => [path, bytes]) } } as never);
  if((e as any)?.type !== 'identity') throw new Error('Missing release identity effect');
  return (e as any).identity.value as string;
}
