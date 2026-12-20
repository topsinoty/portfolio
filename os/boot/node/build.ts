import type { Files } from "../../../packages/core/src/index.ts";
import type { ReleaseInputs } from "../../../packages/release/src/index.ts";
import type { BuildOptions } from "../../../packages/site-build/src/index.ts";
import { nodeHost } from "./node-host.ts";
import type { Installed } from "./types.ts";
import type { Binding } from "../../../packages/shell/src/index.ts";

export function isSiteCommand({ name }: Binding) {
  return ["build", "check", "verify"].includes(name);
}

export async function buildPages(
  system: Installed,
  os: Files,
  options: BuildOptions,
  identity: ReleaseInputs,
) {
  const messages: Array<string> = [];
  let pages: Files | undefined;

  const machine = await nodeHost(system, {
    os,
    options,
    identity,
    write(text) {
      messages.push(text);
    },
    deliver(files) {
      pages = files;
    },
  });

  async function run(name: string, parameters: ReadonlyArray<string>) {
    const command = system.plan.commands.find((binding) => binding.name === name);

    if (!command) {
      throw new Error(`NOT_INSTALLED: ${name}`);
    }

    const result = await machine.kernel.call("run", command.path, parameters);

    if (result.code !== 0) {
      throw new Error(`${name} ${result.reason}: ${messages.join("")}`);
    }
  }

  try {
    await run("check", []);
    await run("build", ["--all"]);

    if (!pages) {
      throw new Error("Build produced no output");
    }

    return pages;
  } finally {
    await machine.shutdown();
  }
}
