import type { Output } from "@tools/types";
import { installation } from "@tools/installation";
import { nodeHost } from "@tools/node-host";
import { preparePackages } from "@tools/pkgm";
import { folder } from "@tools/snapshot";

const identity = {
  releaseId: "local",
  commit: "local",
  sourceDateEpoch: 0,
};

export async function runLine(root: string, line: string, output: Output): Promise<number> {
  const os = await folder(root);
  const { archive, build } = await preparePackages();
  const system = await installation(build, archive, os);

  const machine = await nodeHost(system, {
    os,
    identity,
    write(text) {
      output.write(text);
    },
  });

  try {
    const { code } = await machine.kernel.call("run", "sh", [line]);

    return code;
  } finally {
    await machine.shutdown();
  }
}
