import { kernelMachine } from "~/usr/lib/runtime/kernel/client";
import { noop } from "~/usr/lib/runtime/kernel/io";

export function hostPolicy(source: string) {
  const machine = kernelMachine("/", "", 0, noop);

  return (name: string) => machine.hostPolicy(source, name);
}
