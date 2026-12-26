import type {
  KernelPorts,
  Registration,
  SpawnOptions,
  SystemEvent,
} from "~/lib/runtime/kernel/types";
import { kernelMachine } from "~/lib/runtime/kernel/client";

export function createPrograms(options: KernelPorts, publish: (event: SystemEvent) => void) {
  const machine = kernelMachine(options.layout, options.version, options.clock(), publish);
  const registry = new Map<string, Registration>();

  function register(program: Registration) {
    machine.register(program.name);
    registry.set(program.name, program);

    return () => {
      if (registry.get(program.name) !== program) {
        return;
      }

      registry.delete(program.name);
      machine.unregister(program.name);
    };
  }

  for (const program of options.programs) {
    register(program);
  }

  function launch(
    caller: number,
    name: string,
    parameters: ReadonlyArray<string>,
    input: SpawnOptions,
  ) {
    const registration = registry.get(name);

    if (!registration) {
      throw new Error("NOT_FOUND");
    }

    const { pid, parentPid } = machine.spawn(
      registration,
      {
        caller,
        startedAt: 0,
        ...(input.cwd !== undefined && { cwd: input.cwd }),
        args: [...(registration.publicArgs?.(parameters) ?? [])],
        ...(input.window !== undefined && { window: input.window }),
        stdio: input.stdio ?? "inherit",
      },
      options.clock(),
    );

    return { pid, parentPid, registration };
  }

  return { machine, register, launch };
}
