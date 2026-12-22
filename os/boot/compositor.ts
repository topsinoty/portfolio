import { create, type Message } from "@packages/wm";
import { listeners, type Link } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { collect } from "~/usr/lib/runtime/package";
import type { Control } from "~/usr/lib/runtime/ports";
import type { Display, System, Windows } from "~/boot/display/types";
import { createDesk } from "~/boot/desk";
import { createPicker } from "~/boot/picker";
import { readSources } from "~/boot/sources";

export async function createCompositor(
  kernel: Link<Control>,
  system: System,
  fs: FileSystem,
  display: Promise<Display>,
) {
  const home = await kernel.call("home");
  const manager = create({ home });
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

  async function reload() {
    const [read] = collect(step("load"), "read");
    const sources = await readSources(fs, read?.paths ?? []);
    const [result] = collect(step({ settings: { sources } }), "problems");

    return { problem: result?.problems[0] };
  }

  const search = createPicker({
    fs,
    home,
    display,
    open: desk.open,
  });

  async function exec(program: string, parameters: ReadonlyArray<string>) {
    if (program === "picker") {
      void search(parameters);

      return;
    }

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
