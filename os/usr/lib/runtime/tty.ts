import type { Session, TerminalDriver } from "~/usr/lib/runtime/ports";
import { processList, transcripts } from "~/usr/lib/runtime/schema";
import type { TerminalControl, TerminalEvents, TerminalOutput } from "~/usr/lib/runtime/types";
import { type Link } from "~/usr/lib/runtime/core";
import { link } from "~/usr/lib/runtime/core/port";
import { invoke, serveProgram, type ProgramContext } from "~/usr/lib/program";
import { serveTty, type Tty } from "~/usr/lib/runtime/terminal";
import { create } from "@packages/tty";

export function start(port: MessagePort, services: MessagePort) {
  type Attached = Readonly<{ tty: Tty; process: Link<TerminalEvents>; key?: string }>;
  const system = link<Session>(services);
  const attached = new Map<number, Attached>();
  const { promise: driver, resolve } = Promise.withResolvers<Link<TerminalDriver>>();
  const { promise: started, resolve: begin } = Promise.withResolvers<ProgramContext>();
  const transcript = create({ kind: "transcript" });
  let isSaving = false;

  async function save() {
    isSaving = false;
    const context = await started;

    await invoke(context, "state@1", "write", {
      key: "tty",
      value: Object.fromEntries(transcript.save().transcript?.entries ?? []),
    });
  }

  function record(key: string | undefined, text: string) {
    if (key === undefined) {
      return;
    }

    transcript.step({
      record: {
        key,
        text,
      },
    });

    if (isSaving) {
      return;
    }

    isSaving = true;
    queueMicrotask(() => void save());
  }

  async function windowOf(pid: number) {
    const context = await started;
    const { processes } = processList.parse(await invoke(context, "process@1", "snapshot"));

    return processes.find((item) => item.pid === pid)?.window;
  }

  async function attach(pid: number, streams: MessagePort) {
    const { port1, port2 } = new MessageChannel();
    const tty = serveTty(port1);
    const process = link<TerminalEvents>(streams);
    const { stdin, stdout } = tty.attach();
    const queued: Array<string> = [];
    const state: { key?: string; isLoaded: boolean } = { isLoaded: false };

    process.expose<TerminalOutput>({
      write(text) {
        if (state.isLoaded) {
          stdout.write(text);
          record(state.key, text);
        } else {
          queued.push(text);
        }
      },
    });

    stdin.onData((text) => {
      process.send("data", text);
    });

    stdin.onResize((columns, rows) => {
      process.send("resize", columns, rows);
    });

    stdin.onInterrupt(() => {
      process.send("interrupt");
    });

    const key = await windowOf(pid);

    const effect = key === undefined ? undefined : transcript.step({ replay: { key } })[0];

    const replay =
      effect && typeof effect === "object" && "replayed" in effect ? effect.replayed.text : "";

    attached.set(pid, {
      tty,
      process,
      ...(key !== undefined && { key }),
    });

    if (key !== undefined) {
      state.key = key;
    }

    stdout.write(replay);
    state.isLoaded = true;

    for (const text of queued.splice(0)) {
      stdout.write(text);
      record(key, text);
    }

    const page = await driver;

    await page.call("open", pid, port2);
  }

  function detach(pid: number) {
    const item = attached.get(pid);

    attached.delete(pid);
    item?.tty.dispose();
    item?.process.close();
  }

  system.expose<TerminalControl>({
    attach(pid, streams) {
      void attach(pid, streams);
    },
    detach,
  });

  serveProgram(port, {
    async start(context) {
      begin(context);

      const saved = transcripts.safeParse(await invoke(context, "state@1", "read", "tty"));

      const entries = Object.entries(saved.success ? saved.data : {});

      for (const [key, text] of entries) {
        transcript.step({
          record: {
            key,
            text,
          },
        });
      }

      resolve(link<TerminalDriver>(await system.call("driver")));
      context.ready();
    },
    async stop() {
      for (const pid of attached.keys()) {
        detach(pid);
      }

      const page = await driver;

      page.close();
      system.close();
    },
  });
}
