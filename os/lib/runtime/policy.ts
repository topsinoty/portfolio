import { kernelMachine } from "~/lib/runtime/kernel/client";
import { noop } from "~/lib/runtime/kernel/io";
import type { os } from "@modules/os@1";

export function watchPolicy(source: string, layout: os.LayoutConfig) {
  const machine = kernelMachine(layout, "", 0, noop);

  return (name: string) => machine.watchPolicy(source, name);
}
