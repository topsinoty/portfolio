import { commandModule } from "./schema.ts";
import { serveProgram } from "../../../../packages/kernel/src/index.ts";
import { commandProgram } from "../../../../packages/shell/src/index.ts";

export function start(port: MessagePort, services: MessagePort, target: unknown) {
  services.close();

  serveProgram(port, commandProgram(commandModule.parse(target)));
}
