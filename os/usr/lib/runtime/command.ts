import { commandModule } from "~/usr/lib/runtime/schema";
import { serveProgram } from "~/usr/lib/program";
import { commandProgram } from "~/usr/lib/command";

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  services.close();

  serveProgram(port, commandProgram(commandModule.parse(target)));
}
