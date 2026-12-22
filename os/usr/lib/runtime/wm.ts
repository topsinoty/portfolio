import type { Session, WindowEvents, WindowServer } from "~/usr/lib/runtime/ports";
import { createDesk } from "~/usr/lib/runtime/desk";
import { publish } from "~/usr/lib/runtime/core/mirror";
import { type Changes, listeners } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { serveProgram, type ProgramContext } from "~/usr/lib/program";
import { create, type Desk, type Message } from "@packages/wm";

function manage(context: ProgramContext) {
  const manager = create({});
  const changed = listeners<[]>();

  const state: { desk: Desk } = {
    desk: {
      windows: [],
      workspace: 1,
    },
  };

  return {
    state: () => state.desk,
    subscribe: changed.add,
    step(message: Message) {
      const effects = manager.step(message);

      for (const effect of effects) {
        if ("render" in effect) {
          state.desk = effect.render;
          changed.emit();
        }

        if ("stop" in effect) {
          void context.sys.kill(effect.stop.pid);
        }
      }

      return effects;
    },
  };
}

export type Windows = ReturnType<typeof manage>;

export function start(port: MessagePort, services: MessagePort) {
  const system = link<Session>(services);

  serveProgram(port, {
    async start(context) {
      const display = link<Changes<Desk>>(await system.call("driver"));
      const measured = Promise.withResolvers<undefined>();
      const windows = manage(context);
      const desk = createDesk(context, windows);

      system.expose<WindowEvents>({
        exited: desk.exited,
        moved() {
          void desk.save();
        },
      });

      display.expose<WindowServer>({
        step(message) {
          windows.step(message);

          if ("resize" in message) {
            measured.resolve(undefined);
          }
        },
        open: desk.open,
      });

      publish(display, windows);
      context.ready();
      await measured.promise;
      await desk.restore();
      windows.subscribe(() => void desk.save());
    },
    stop() {
      system.close();
    },
  });
}
