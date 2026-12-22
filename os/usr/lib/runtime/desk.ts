import type { Launch, Placement } from "~/usr/lib/runtime/types";
import { processList, savedDesk } from "~/usr/lib/runtime/schema";
import { sequence } from "~/usr/lib/runtime/core";
import { collect } from "~/usr/lib/runtime/package";
import { invoke, type ProgramContext } from "~/usr/lib/program";
import type { Windows } from "~/usr/lib/runtime/wm";

const titles = new Map([
  ["sh", "Terminal"],
  ["edit", "Editor"],
  ["preview", "Preview"],
]);

async function running(context: ProgramContext) {
  const snapshot = await invoke(context, "process@1", "snapshot");

  return processList.parse(snapshot).processes;
}

export function createDesk(context: ProgramContext, wm: Windows) {
  const launches = new Map<number, Launch>();
  let pending: Promise<void> = Promise.resolve();
  let isRestored = false;

  async function persist() {
    const processes = await running(context);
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

    await invoke(context, "state@1", "write", {
      key: "wm",
      value: {
        workspace: wm.state().workspace,
        windows,
      },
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
      create: {
        pid,
        title: saved?.title ?? titles.get(launch.program) ?? launch.program,
        workspace: saved?.workspace ?? (launch.program === "sh" ? wm.state().workspace : 2),
        ...(saved && { rect: saved.rect }),
      },
    });

    const [opened] = collect(effects, "opened");

    if (!opened) {
      return;
    }

    const { id } = opened;

    launches.set(id, launch);

    if (saved && saved.state !== "normal") {
      wm.step({
        setState: {
          id,
          state: saved.state,
        },
      });
    }
  }

  async function open(program: string, parameters: ReadonlyArray<string>, saved?: Placement) {
    const launch = {
      program,
      key: saved?.key ?? crypto.randomUUID(),
      args: [...parameters],
    };

    const ticket = await context.sys.spawn(program, parameters, {
      window: launch.key,
      ...(saved && { cwd: saved.cwd }),
    });

    place(ticket.pid, launch, saved);

    if (!(await ticket.ready)) {
      exited(ticket.pid);
      throw new Error(`Could not start ${program}`);
    }

    return ticket.pid;
  }

  async function restore() {
    try {
      await adopt();
    } finally {
      isRestored = true;
    }
  }

  async function adopt() {
    const saved = savedDesk.safeParse(await invoke(context, "state@1", "read", "wm"));

    if (!saved.success) {
      return;
    }

    const alive = await running(context);
    const windows = saved.data.windows.toSorted((a, b) => a.z - b.z);

    await sequence(windows, async (item) => {
      const live = alive.find((entry) => entry.window === item.key);

      if (live) {
        place(live.pid, item, item);
      } else {
        await open(item.program, item.args, item);
      }
    });

    wm.step({ switchWorkspace: { workspace: saved.data.workspace } });
  }

  function exited(pid: number) {
    const window = wm.state().windows.find((item) => item.pid === pid);

    if (!window) {
      return;
    }

    launches.delete(window.id);
    wm.step({ remove: { id: window.id } });
  }

  return {
    open,
    save,
    restore,
    exited,
  };
}
