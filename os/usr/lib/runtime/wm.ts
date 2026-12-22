import type { Endpoint, Session, WindowEvents, WindowServer } from "~/usr/lib/runtime/ports";
import { createDesk } from "~/usr/lib/runtime/desk";
import { publish } from "~/usr/lib/runtime/core/mirror";
import { type Changes, decode, listeners } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { missing } from "~/usr/lib/runtime/filesystem/missing";
import { collect } from "~/usr/lib/runtime/package";
import { serveProgram, type ProgramContext } from "~/usr/lib/program";
import { create, type Desk, type Effect, type Message } from "@packages/wm";

function manage(context: ProgramContext) {
  const manager = create({ home: context.env["HOME"] ?? "/" });
  const changed = listeners<[]>();
  const [initial] = collect(manager.step({ settings: { sources: [] } }), "render");

  if (!initial) {
    throw new Error("The window manager did not draw a desk");
  }

  const state = { desk: initial };

  return {
    state: () => state.desk,
    subscribe: changed.add,
    step(message: Message): ReadonlyArray<Effect> {
      const effects = manager.step(message);

      for (const effect of effects) {
        if (typeof effect === "object" && "render" in effect) {
          state.desk = effect.render;
          changed.emit();
        }

        if (typeof effect === "object" && "stop" in effect) {
          void context.sys.kill(effect.stop.pid);
        }
      }

      return effects;
    },
  };
}

export type Windows = ReturnType<typeof manage>;

async function source(context: ProgramContext, path: string) {
  const isFound = (await context.fs.stat(path)) !== missing;

  return isFound
    ? [
        {
          path,
          text: decode(await context.fs.read(path)),
        },
      ]
    : [];
}

async function load(context: ProgramContext, windows: Windows) {
  const [read] = collect(windows.step("load"), "read");
  const found = await Promise.all((read?.paths ?? []).map(async (path) => source(context, path)));
  const [result] = collect(windows.step({ settings: { sources: found.flat() } }), "problems");

  return result?.problems[0];
}

export function start(port: MessagePort, services: MessagePort) {
  const system = link<Session>(services);

  serveProgram(port, {
    async start(context) {
      const display = link<Changes<Desk>>(await system.call("driver"));
      const measured = Promise.withResolvers<undefined>();
      const windows = manage(context);
      const desk = createDesk(context, windows);

      async function key(name: string) {
        const effects = windows.step({ key: { key: name } });

        await Promise.all(
          collect(effects, "run").map(async (effect) => desk.open(effect.program, effect.args)),
        );

        return {
          search: effects.includes("search"),
          desk: windows.state(),
        };
      }

      system.expose<WindowEvents & Endpoint>({
        exited: desk.exited,
        moved() {
          void desk.save();
        },
        async invoke(service, method) {
          if (`${service}.${method}` !== "window@1.reload") {
            throw new Error(`UNSUPPORTED: ${service}.${method}`);
          }

          return { problem: await load(context, windows) };
        },
      });

      display.expose<WindowServer>({
        step(message) {
          windows.step(message);

          if (typeof message === "object" && "resize" in message) {
            measured.resolve(undefined);
          }
        },
        open: desk.open,
        key,
      });

      publish(display, windows);
      await load(context, windows);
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
