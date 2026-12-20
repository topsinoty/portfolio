import * as z from "zod/mini";
import { serveProgram } from "../../../../packages/kernel/src/index.ts";
import { commandProgram, type Command } from "../../../../packages/shell/src/index.ts";

const run = z.custom<Command["run"]>((value) => typeof value === "function");
const text = z.string();

const spec = z.object({
  name: text,
  usage: text,
  description: text,
});

const command = z.object({
  run,
  spec,
});

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  services.close();

  serveProgram(port, commandProgram(command.parse(target)));
}
