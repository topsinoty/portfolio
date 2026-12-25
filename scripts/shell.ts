import type { Output } from "@scripts/types";
import { installation } from "@scripts/installation";
import { nodeHost } from "@scripts/node-host";
import { preparePackages } from "@scripts/pkgm";
import { folder } from "@scripts/snapshot";

const identity = { releaseId: "local", commit: "local", sourceDateEpoch: 0 };

export async function runLine(root: string, line: string, output: Output): Promise<number> {
  const os = await folder(root);
  const { archive, build } = await preparePackages();
  const system = await installation(build, archive, os, {});

  const machine = await nodeHost(system, {
    os,
    identity,
    write(text) {
      output.write(text);
    },
  });

  try {
    const { code } = await machine.kernel.remote.run("sh", [line]);

    return code;
  } finally {
    await machine.shutdown();
  }
}
