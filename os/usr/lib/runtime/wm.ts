import type { Session, WindowEvents } from "./ports.ts";
import { createDesk } from "./desk.ts";
import { link, publish, type Changes } from "../../../../packages/core/src/index.ts";
import { serveProgram } from "../../../../packages/kernel/src/index.ts";
import {
  createWindowManager,
  type Area,
  type Desk,
  type WindowCommands,
  type WindowManager,
} from "../../../../packages/wm/src/index.ts";

function commands(
  wm: WindowManager,
  open: WindowCommands["open"],
  resize: WindowCommands["resize"],
) {
  return {
    open,
    resize,
    focus: (id) => {
      wm.focus(id);
    },
    move: (id, rect) => {
      wm.move(id, rect);
    },
    setState: (id, state) => {
      wm.setState(id, state);
    },
    close: (id) => {
      wm.close(id);
    },
    switchWorkspace: (workspace) => {
      wm.switchWorkspace(workspace);
    },
    focusToward: (direction) => {
      wm.focusToward(direction);
    },
    configure: (gap) => {
      wm.configure(gap);
    },
  } satisfies WindowCommands;
}

function deskOf(wm: WindowManager): Desk {
  const focused = wm.focused();

  return {
    windows: wm.list(),
    workspace: wm.workspace(),
    ...(focused !== undefined && { focused }),
  };
}

export function start(port: MessagePort, services: MessagePort) {
  const system = link<Session>(services);

  serveProgram(port, {
    async start(context) {
      const display = link<Changes<Desk>>(await system.call("driver"));
      const measured = Promise.withResolvers<undefined>();
      const size: { area?: Area } = {};

      const wm = createWindowManager({
        area: () =>
          size.area ?? {
            width: 0,
            height: 0,
          },
        stop(pid) {
          void context.sys.kill(pid);
        },
      });

      const desk = createDesk(context, wm);

      system.expose<WindowEvents>({
        exited: desk.exited,
        moved() {
          void desk.save();
        },
      });

      display.expose<WindowCommands>(
        commands(wm, desk.open, (area) => {
          size.area = area;
          measured.resolve(undefined);
        }),
      );

      publish(display, {
        state: () => deskOf(wm),
        subscribe: (listener) => wm.subscribe(listener),
      });

      context.ready();
      await measured.promise;
      await desk.restore();
      wm.subscribe(() => void desk.save());
    },
    stop() {
      system.close();
    },
  });
}
