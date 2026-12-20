import { nodeFs } from "../../packages/fs/node/index.ts";
import type { FsAdapter } from "../../packages/fs/src/index.ts";
import { createKernel } from "../../packages/kernel/src/index.ts";
import { shellRegistration, type Shell } from "../../packages/shell/src/index.ts";
import { build, type Diagnostic } from "../../packages/site-build/src/index.ts";
import {
  registerCommands,
  type Action,
  type ActionResult,
} from "../../os/usr/lib/commands/index.ts";
import { siteInputs } from "./snapshot.ts";

interface Output {
  write(value: string): void;
}

function describe({ path, line, column, severity, code, message }: Diagnostic) {
  return `${path}:${String(line)}:${String(column)} ${severity} ${code} ${message}`;
}

async function check(fs: FsAdapter, parameters: ReadonlyArray<string>): Promise<ActionResult> {
  const [target = "/"] = parameters;
  const snapshot = await fs.snapshot();
  const files = new Map(snapshot.entries());

  const result = await build(siteInputs(files), {
    profiles: "all",
    sourceDateEpoch: 0,
    releaseId: "check",
    origin: "http://127.0.0.1:4390",
    base: "/",
    features: { system: true },
  });

  const problems = result.diagnostics.filter((item) => item.path.startsWith(target));

  if (problems.length === 0) {
    return {
      code: 0,
      output: "No problems found",
    };
  }

  return {
    code: problems.some((item) => item.severity === "error") ? 1 : 0,
    output: problems.map((item) => describe(item)).join("\n"),
    error: "Fix the listed files, then type check",
  };
}

function hostAction(fs: FsAdapter) {
  return async ({ name, args }: Action): Promise<ActionResult> => {
    if (name === "check") {
      return check(fs, args);
    }

    return {
      code: 1,
      error: `${name} needs the browser system. Open the site, choose Enter system, then type ${name}`,
    };
  };
}

export async function runLine(root: string, line: string, output: Output): Promise<number> {
  const fs = await nodeFs(root);
  const kernel = createKernel({ fs });
  const registry = registerCommands(kernel, { execute: hostAction(fs) });
  const { promise, resolve } = Promise.withResolvers<Shell>();

  kernel.register(
    shellRegistration({
      commands: registry.commands,
      connected(_pid, shell) {
        resolve(shell);
      },
    }),
  );

  const ticket = kernel.spawn("sh", [], {
    stdout: output,
    stderr: output,
  });

  if (!(await ticket.ready)) {
    await kernel.shutdown();
    throw new Error("The shell did not start");
  }

  try {
    const shell = await promise;

    return await shell.execute(line);
  } finally {
    registry.dispose();
    await kernel.shutdown();
  }
}
