import { manager } from "@packages/wm";
import { listeners, type Link } from "~/lib/runtime/core";
import type { FileSystem } from "~/lib/runtime/filesystem";
import type { Control } from "~/lib/runtime/ports";
import type { System, Windows } from "~/boot/display/types";
import { createDesk } from "~/boot/desk";
import { readSources } from "~/lib/runtime/filesystem/sources";

export async function createCompositor(kernel: Link<Control>, system: System, fs: FileSystem) {
  const layout = await kernel.call("layout");
  const wm = manager.Instance.create({ home: layout.userHome });
  const changed = listeners<[]>();
  const measured = Promise.withResolvers<undefined>();

  const initial = wm
    .step({
      tag: "settings",
      val: [],
    })
    .find((effect) => effect.tag === "render");

  if (!initial) {
    throw new Error("The window manager did not draw a desk");
  }

  const state = { desk: initial.val };

  function apply(effect: manager.Effect) {
    if (effect.tag === "render") {
      state.desk = effect.val;
      changed.emit();

      return;
    }

    if (effect.tag === "stop") {
      void kernel.call("kill", effect.val);
    }
  }

  function step(message: manager.Message) {
    const effects = wm.step(message);

    for (const effect of effects) {
      apply(effect);
    }

    return effects;
  }

  const desk = createDesk(kernel, system, {
    state: () => state.desk,
    step,
  });

  async function reload() {
    const read = step({ tag: "load" }).find((effect) => effect.tag === "read");
    const sources = await readSources(fs, read?.val ?? []);

    const result = step({
      tag: "settings",
      val: sources,
    }).find((effect) => effect.tag === "problems");

    return { problem: result?.val[0] };
  }

  async function exec(program: string, parameters: ReadonlyArray<string>) {
    await kernel.call("ready", await kernel.call("spawn", program, parameters, {}));
  }

  async function key(name: string) {
    const effects = step({
      tag: "key",
      val: name,
    });

    await Promise.all([
      ...effects
        .filter((effect) => effect.tag === "exec")
        .map(async ({ val }) => exec(val.program, val.args)),
      ...effects
        .filter((effect) => effect.tag === "open")
        .map(async ({ val }) => desk.open(val.program, val.args)),
    ]);

    return state.desk;
  }

  const windows: Windows = {
    desk: () => state.desk,
    subscribe: changed.add,
    send(message) {
      step(message);

      if (message.tag === "resize") {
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
