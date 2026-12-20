import type { Output } from "./types.ts";
import { installation } from "./installation.ts";
import { nodeHost } from "./node-host.ts";
import { localOrigins } from "../../../packages/site-worker/node/index.ts";
import { preparePackages } from "../../../packages/pkgm/node/index.ts";
import { folder } from "./snapshot.ts";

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
