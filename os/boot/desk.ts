import type { manager } from "@packages/wm";
import type { Launch, Placement } from "~/lib/runtime/types";
import { processList, savedDesk } from "~/lib/runtime/schema";
import type { Link } from "~/lib/runtime/core";
import type { Control } from "~/lib/runtime/ports";
import type { System } from "~/boot/display/types";

export type Manager = Readonly<{
  state(): manager.Desk;
  step(message: manager.Message): ReadonlyArray<manager.Effect>;
}>;

export function createDesk(kernel: Link<Control>, system: System, wm: Manager) {
  const launches = new Map<number, Launch>();
  let pending: Promise<void> = Promise.resolve();
  let isRestored = false;

  async function persist() {
    const { processes } = processList.parse(system.snapshot());
    const cwds = new Map(processes.map((item) => [item.pid, item.cwd]));

    const windows = wm.state().windows.flatMap((item) => {
      const launch = launches.get(item.id);
      const { title, workspace, rect, state, z } = item;
      const cwd = cwds.get(item.pid) ?? "~";

      return launch
        ? {
            ...launch,
            title,
            workspace,
            rect,
            state,
            z,
            cwd,
          }
        : [];
    });

    await kernel.call("writeState", "wm", {
      workspace: wm.state().workspace,
      windows,
    });
  }

  function save() {
    if (!isRestored) {
      return pending;
    }

    const previous = pending;

    async function next() {
      try {
        await previous;
      } catch {
        await Promise.resolve();
      }

      await persist();
    }

    pending = next();

    return pending;
  }

  function place(pid: number, launch: Launch, saved?: Placement) {
    const effects = wm.step({
      tag: "create",
      val: {
        pid,
        title: saved?.title ?? launch.program.split("/").at(-1) ?? launch.program,
        workspace: saved?.workspace ?? wm.state().workspace,
        ...(saved && { rect: saved.rect }),
      },
    });

    const opened = effects.find((effect) => effect.tag === "opened");

    if (!opened) {
      return;
    }

    const id = opened.val;

    launches.set(id, launch);

    if (saved && saved.state !== "normal") {
      wm.step({
        tag: "set-state",
        val: {
          id,
          state: saved.state,
        },
      });
    }
  }

  function exited(pid: number) {
    const window = wm.state().windows.find((item) => item.pid === pid);

    if (!window) {
      return;
    }

    launches.delete(window.id);

    wm.step({
      tag: "remove",
      val: window.id,
    });
  }

  async function open(program: string, parameters: ReadonlyArray<string>, saved?: Placement) {
    const launch = {
      program,
      key: saved?.key ?? crypto.randomUUID(),
      args: [...parameters],
    };

    const pid = await kernel.call("spawn", program, parameters, {
      window: launch.key,
      ...(saved && { cwd: saved.cwd }),
    });

    place(pid, launch, saved);

    if (!(await kernel.call("ready", pid))) {
      exited(pid);
      throw new Error(`Could not start ${program}`);
    }

    return pid;
  }

  async function reopen(saved: Placement) {
    try {
      await open(saved.program, saved.args, saved);
    } catch {
      await Promise.resolve();
    }
  }

  async function restore() {
    try {
      const saved = savedDesk.safeParse(await kernel.call("readState", "wm"));

      if (saved.success) {
        const windows = saved.data.windows.toSorted((a, b) => a.z - b.z);

        for (const item of windows) {
          await reopen(item);
        }

        wm.step({
          tag: "switch-workspace",
          val: saved.data.workspace,
        });
      }
    } finally {
      isRestored = true;
    }
  }

  return {
    open,
    save,
    restore,
    exited,
  };
}
