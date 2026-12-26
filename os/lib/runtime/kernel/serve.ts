import type { app } from "@modules/app@1";
import { parseMetadata, type CatalogEntry } from "~/lib/runtime/pkgm";
import { service } from "~/lib/runtime/kernel/services";
import type { Kernel } from "~/lib/runtime/kernel/types";

type Spawner = Pick<Kernel, "spawn" | "wait" | "kill">;

export function brought({ wit = [] }: CatalogEntry) {
  return wit.map(([name, text]) => ({
    ...parseMetadata("definition", { contract: name, wit: text }),
    name,
  }));
}

function outcome(answer: app.Answer): unknown {
  if (answer.outcome.tag === "error") {
    throw new Error(answer.outcome.val);
  }

  const { val } = answer.outcome;

  return val.tag === "json" ? JSON.parse(val.val) : undefined;
}

async function stop(kernel: Spawner, pid: number) {
  try {
    await kernel.kill(pid);
  } catch {
    return;
  }
}

async function served(kernel: Spawner, program: string, call: app.ServiceCall) {
  const reply = Promise.withResolvers<app.Answer>();
  const { pid } = kernel.spawn(program, [], { serve: { call, reply: reply.resolve } });

  async function exited(): Promise<never> {
    const { code } = await kernel.wait(pid);

    throw new Error(`NO_REPLY: ${program} exited with ${String(code)}`);
  }

  try {
    return outcome(await Promise.race([reply.promise, exited()]));
  } finally {
    await stop(kernel, pid);
  }
}

export function provider(
  kernel: Spawner,
  program: string,
  { name: contract, version, methods }: ReturnType<typeof brought>[number],
) {
  return service(
    { name: contract, version, provider: program, access: "declared" },
    async (method, parameters) => {
      if (!methods.includes(method)) {
        throw new Error(`NOT_FOUND: ${contract}.${method}`);
      }

      const call = { id: 1, interface: contract, method, args: JSON.stringify(parameters ?? {}) };

      return served(kernel, program, call);
    },
  );
}
