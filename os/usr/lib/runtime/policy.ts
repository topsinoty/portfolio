import { kernelMachine } from "~/usr/lib/runtime/kernel/client";
import type { HostKind } from "@packages/kernel";

export function hostPolicy(source: string) {
  const machine = kernelMachine("/", "", 0);
  const policyFor = (kind: HostKind, name: string) => machine.hostPolicy(source, kind, name);

  return {
    kernel: policyFor("kernel", "kernel"),
    program: (name: string) => policyFor("program", name),
    command: (name: string) => policyFor("command", name),
  };
}
