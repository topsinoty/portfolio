import { kernelMachine } from "~/lib/runtime/kernel/client";
import { noop } from "~/lib/runtime/kernel/io";

export function watchPolicy(source: string) {
  const machine = kernelMachine("/", "", 0, noop);

  return (name: string) => machine.watchPolicy(source, name);
}
