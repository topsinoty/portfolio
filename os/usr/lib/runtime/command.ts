import { commandModule } from "~/usr/lib/runtime/schema";
import { serveProgram } from "@packages/kernel";
import { commandProgram } from "~/usr/lib/command/program";

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  services.close();

  serveProgram(port, commandProgram(commandModule.parse(target)));
}
