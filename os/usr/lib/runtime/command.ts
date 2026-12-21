import { commandModule } from "~/usr/lib/runtime/schema";
import { serveProgram } from "@packages/kernel";
import { commandProgram } from "@packages/shell";

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  services.close();

  serveProgram(port, commandProgram(commandModule.parse(target)));
}
