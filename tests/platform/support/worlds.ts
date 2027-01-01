import { cp, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const worlds = `package test:worlds;

world program {
  export os:program/program@0.7.0;
}

world kernel {
  import os:platform/platform@0.6.0;
  export os:kernel/kernel@0.7.0;
  export os:process/process@0.7.0;
}
`;

export const witPath = await mkdtemp(path.join(tmpdir(), "worlds-"));

await cp("os/share/contracts/wit/deps", path.join(witPath, "deps"), { recursive: true });
await writeFile(path.join(witPath, "worlds.wit"), worlds);
