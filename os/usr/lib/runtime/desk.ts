import type { Launch, Placement } from "~/usr/lib/runtime/types";
import { processList, savedDesk } from "~/usr/lib/runtime/schema";
import { sequence } from "@packages/core";
import { invoke, type ProgramContext } from "@packages/kernel";
import type { WindowManager } from "@packages/wm";

const titles = new Map([
  ["sh", "Terminal"],
  ["edit", "Editor"],
  ["preview", "Preview"],
]);

async function running(context: ProgramContext) {
  const snapshot = await invoke(context, "process@1", "snapshot");

  return processList.parse(snapshot).processes;
}

export function createDesk(context: ProgramContext, wm: WindowManager) {
  const launches = new Map<number, Launch>();
  let pending: Promise<void> = Promise.resolve();

  async function persist() {
    const processes = await running(context);
    const cwds = new Map(processes.map((item) => [item.pid, item.cwd]));

    const windows = wm.list().flatMap((item) => {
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
        workspace: wm.workspace(),
        windows,
      },
    });
  }

  function save() {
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
    const id = wm.create({
      pid,
      title: saved?.title ?? titles.get(launch.program) ?? launch.program,
      workspace: saved?.workspace ?? (launch.program === "sh" ? wm.workspace() : 2),
      ...(saved && { rect: saved.rect }),
    });

    launches.set(id, launch);

    if (saved && saved.state !== "normal") {
      wm.setState(id, saved.state);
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

    wm.switchWorkspace(saved.data.workspace);
  }

  function exited(pid: number) {
    const window = wm.byPid(pid);

    if (!window) {
      return;
    }

    launches.delete(window.id);
    wm.remove(window.id);
  }

  return {
    open,
    save,
    restore,
    exited,
  };
}
