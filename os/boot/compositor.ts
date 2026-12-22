import { create, type Message } from "@packages/wm";
import { decode, listeners, type Link } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { missing } from "~/usr/lib/runtime/filesystem/missing";
import { collect } from "~/usr/lib/runtime/package";
import type { Control } from "~/usr/lib/runtime/ports";
import type { System, Windows } from "~/boot/display/types";
import { createDesk } from "~/boot/desk";

export async function createCompositor(kernel: Link<Control>, system: System, fs: FileSystem) {
  const manager = create({ home: await kernel.call("home") });
  const changed = listeners<[]>();
  const measured = Promise.withResolvers<undefined>();
  const [initial] = collect(manager.step({ settings: { sources: [] } }), "render");

  if (!initial) {
    throw new Error("The window manager did not draw a desk");
  }

  const state = { desk: initial };

  function step(message: Message) {
    const effects = manager.step(message);

    for (const effect of effects) {
      if (typeof effect === "object" && "render" in effect) {
        state.desk = effect.render;
        changed.emit();
      }

      if (typeof effect === "object" && "stop" in effect) {
        void kernel.call("kill", effect.stop.pid);
      }
    }

    return effects;
  }

  const desk = createDesk(kernel, system, {
    state: () => state.desk,
    step,
  });

  async function source(path: string) {
    const isFound = (await fs.stat(path)) !== missing;

    return isFound
      ? [
          {
            path,
            text: decode(await fs.read(path)),
          },
        ]
      : [];
  }

  async function reload() {
    const [read] = collect(step("load"), "read");
    const found = await Promise.all((read?.paths ?? []).map(async (path) => source(path)));
    const [result] = collect(step({ settings: { sources: found.flat() } }), "problems");

    return { problem: result?.problems[0] };
  }

  async function exec(program: string, parameters: ReadonlyArray<string>) {
    await kernel.call("ready", await kernel.call("spawn", program, parameters, {}));
  }

  async function key(name: string) {
    const effects = step({ key: { key: name } });

    await Promise.all([
      ...collect(effects, "exec").map(async (effect) => exec(effect.program, effect.args)),
      ...collect(effects, "open").map(async (effect) => desk.open(effect.program, effect.args)),
    ]);

    return state.desk;
  }

  const windows: Windows = {
    desk: () => state.desk,
    subscribe: changed.add,
    send(message) {
      step(message);

      if (typeof message === "object" && "resize" in message) {
        measured.resolve(undefined);
      }
    },
    open: desk.open,
    exec,
    key,
  };

  const events = new Map<string, (pid: number) => void>([
    ["exited", desk.exited],
    ["cwd", () => void desk.save()],
  ]);

  system.subscribe((event) => {
    events.get(event.kind)?.(event.pid);
  });

  await reload();

  async function restore() {
    await measured.promise;
    await desk.restore();
    changed.add(() => void desk.save());
  }

  void restore();

  return {
    windows,
    reload,
    open: desk.open,
  };
}
