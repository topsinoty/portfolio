import type { KernelPorts, Registration, SpawnOptions } from "~/usr/lib/runtime/kernel/types";
import { normalize } from "~/usr/lib/runtime/core";
import { kernelMachine } from "~/usr/lib/runtime/kernel/client";

export function createPrograms(options: KernelPorts) {
  const machine = kernelMachine(options.home, options.version, options.clock());
  const registry = new Map<string, Registration>();

  function register(program: Registration) {
    machine.available();

    if (registry.has(program.name)) {
      throw new Error("CONFLICT");
    }

    registry.set(program.name, program);

    return () => {
      if (registry.get(program.name) === program) {
        registry.delete(program.name);
      }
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
    machine.available();
    const registration = registry.get(name);

    if (!registration) {
      throw new Error("NOT_FOUND");
    }

    const { pid, parentPid } = machine.spawn(
      registration,
      {
        caller,
        grants: registration,
        startedAt: 0,
        cwd: normalize(input.cwd ?? options.home),
        args: [...(registration.publicArgs?.(parameters) ?? [])],
        window: input.window,
      },
      options.clock(),
    );

    return {
      pid,
      parentPid,
      registration,
    };
  }

  return {
    machine,
    register,
    launch,
  };
}
