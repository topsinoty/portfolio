import { commandModule } from "~/lib/runtime/schema";
import { serveProgram } from "~/lib/host";
import { commandProgram } from "~/lib/command";

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  services.close();

  serveProgram(port, commandProgram(commandModule.parse(target)));
}
