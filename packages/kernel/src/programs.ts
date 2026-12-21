import type { KernelPorts, Registration, SpawnOptions } from "./types.ts";
import { normalize } from "@packages/core";
import { Machine, initSync } from "../build/native.js";
import image from "../build/image.json" with { type: "json" };

const runtime = { isReady: false };

export function createPrograms(options: KernelPorts) {
  if (!runtime.isReady) {
    initSync({ module: Uint8Array.fromBase64(image) });
    runtime.isReady = true;
  }

  const machine = new Machine(options.home, options.version, options.clock());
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

    const { pid, parentPid } = machine.spawn(registration, {
      caller,
      grants: registration,
      startedAt: options.clock(),
      cwd: normalize(input.cwd ?? options.home),
      args: [...(registration.publicArgs?.(parameters) ?? [])],
      window: input.window,
    });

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
