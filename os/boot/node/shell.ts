import type { Output } from "~/boot/node/types";
import { installation } from "~/boot/node/installation";
import { nodeHost } from "~/boot/node/node-host";
import { localOrigins } from "@packages/site-worker/node";
import { preparePackages } from "@packages/pkgm/node";
import { folder } from "~/boot/node/snapshot";

const identity = {
  releaseId: "local",
  commit: "local",
  sourceDateEpoch: 0,
};

export async function runLine(root: string, line: string, output: Output): Promise<number> {
  const os = await folder(root);
  const { archive, build } = await preparePackages();
  const system = await installation(build, archive, os, (command) => !command.graphical);

  const machine = await nodeHost(system, {
    os,
    identity,
    options: {
      releaseId: identity.releaseId,
      sourceDateEpoch: identity.sourceDateEpoch,
      profiles: "all",
      base: "/",
      origin: localOrigins.site,
      features: { system: true },
    },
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
