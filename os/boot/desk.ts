import type { manager } from "@packages/wm";
import type { Launch, Placement } from "~/lib/runtime/types";
import { savedDesk } from "~/lib/runtime/schema";
import type { Link } from "~/lib/runtime/core";
import type { Control } from "~/lib/runtime/ports";
import type { System } from "~/boot/display/types";

export type Manager = Readonly<{
  state(): manager.Desk;
  step(message: manager.Message): ReadonlyArray<manager.Effect>;
}>;

export class Desk {
  readonly #kernel: Link<Control>;
  readonly #system: System;
  readonly #wm: Manager;
  readonly #launches = new Map<number, Launch>();
  #pending: Promise<void> = Promise.resolve();
  #isRestored = false;

  readonly save = () => {
    if (!this.#isRestored) {
      return this.#pending;
    }

    const previous = this.#pending;

    const next = async () => {
      try {
        await previous;
      } catch {
        await Promise.resolve();
      }

      await this.#persist();
    };

    this.#pending = next();

    return this.#pending;
  };

  readonly exited = (pid: number) => {
    const window = this.#wm.state().windows.find((item) => item.pid === pid);

    if (!window) {
      return;
    }

    this.#launches.delete(window.id);

    this.#wm.step({
      tag: "remove",
      val: window.id,
    });
  };

  readonly open = async (program: string, parameters: ReadonlyArray<string>, saved?: Placement) => {
    const launch = {
      program,
      key: saved?.key ?? crypto.randomUUID(),
      args: [...parameters],
    };

    const pid = await this.#kernel.call("spawn", program, parameters, {
      window: launch.key,
      ...(saved && { cwd: saved.cwd }),
    });

    this.#place(pid, launch, saved);

    if (!(await this.#kernel.call("ready", pid))) {
      this.exited(pid);
      throw new Error(`Could not start ${program}`);
    }

    return pid;
  };

  readonly restore = async () => {
    try {
      const saved = savedDesk.safeParse(await this.#kernel.call("readState", "wm"));

      if (saved.success) {
        const windows = saved.data.windows.toSorted((a, b) => a.z - b.z);

        for (const item of windows) {
          await this.#reopen(item);
        }

        this.#wm.step({
          tag: "switch-workspace",
          val: saved.data.workspace,
        });
      }
    } finally {
      this.#isRestored = true;
    }
  };

  constructor(kernel: Link<Control>, system: System, wm: Manager) {
    this.#kernel = kernel;
    this.#system = system;
    this.#wm = wm;
  }

  async #persist() {
    const { processes } = this.#system.snapshot();
    const cwds = new Map(processes.map((item) => [item.pid, item.cwd]));

    const windows = this.#wm.state().windows.flatMap((item) => {
      const launch = this.#launches.get(item.id);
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

    await this.#kernel.call("writeState", "wm", {
      workspace: this.#wm.state().workspace,
      windows,
    });
  }

  #place(pid: number, launch: Launch, saved?: Placement) {
    const effects = this.#wm.step({
      tag: "create",
      val: {
        pid,
        title: saved?.title ?? launch.program.split("/").at(-1) ?? launch.program,
        workspace: saved?.workspace ?? this.#wm.state().workspace,
        ...(saved && { rect: saved.rect }),
      },
    });

    const opened = effects.find((effect) => effect.tag === "opened");

    if (!opened) {
      return;
    }

    const id = opened.val;

    this.#launches.set(id, launch);

    if (saved && saved.state !== "normal") {
      this.#wm.step({
        tag: "set-state",
        val: {
          id,
          state: saved.state,
        },
      });
    }
  }

  async #reopen(saved: Placement) {
    try {
      await this.open(saved.program, saved.args, saved);
    } catch {
      await Promise.resolve();
    }
  }
}
