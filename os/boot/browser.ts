import { runtimeSchema } from "~/boot/schema";
import { decode, type Link } from "~/lib/runtime/core";
import { moduleUrl } from "~/lib/runtime/executable";
import type { Control } from "~/lib/runtime/ports";
import { Loader } from "~/boot/loader";
import { powerOn } from "~/boot/machine";
import type { BootLog, BootSettings, Running } from "~/boot/types";
import { drivers } from "~/boot/drivers";
import { fetchBytes, network } from "~/boot/drivers/network";
import { storageDriver } from "~/boot/drivers/storage";
import { displayServer } from "~/boot/drivers/display";

export type MachineParts = Readonly<{
  root: string;
  log: BootLog;
  run: Running;
  settings: BootSettings;
  exit: () => Promise<void>;
}>;

export async function startMachine({ root, log, run, settings, exit }: MachineParts) {
  const bytes = await fetchBytes(`${root}/_runtime.json`);
  const runtime = runtimeSchema.parse(JSON.parse(decode(bytes)));
  const kernel = Promise.withResolvers<Link<Control>>();

  const display = displayServer({
    exit,
    kernel: kernel.promise,
    undo: run.undo,
    release: settings.release,
  });

  const storage = storageDriver({
    root,
    log,
    release: settings.release,
    undo: run.undo,
  });

  const machine = await powerOn(
    runtime.plan,
    {
      driver: drivers({
        storage,
        network,
        display: display.driver,
      }),
      terminal: display.terminal,
      changed: display.changed,
      report: display.announce,
      failed: display.announce,
      output: display.announce,
      journal: log.journaled,
      load: new Loader(runtime.archive, {
        read: async ({ label }) => fetchBytes(`${root}${moduleUrl(label)}`),
        report: log.artifact,
        file: display.file,
      }).load,
      open(name, port, failed) {
        const worker = new Worker(`${root}/_hosts/host.js`, {
          type: "module",
          name,
        });

        worker.addEventListener("error", failed);
        worker.postMessage(port, [port]);

        return () => {
          worker.terminate();
        };
      },
      schedule(task, delay) {
        const timer = setTimeout(task, delay);

        return () => {
          clearTimeout(timer);
        };
      },
    },
    (linked) => {
      kernel.resolve(linked);
      log.connect(linked);
    },
  );

  return {
    plan: runtime.plan,
    shutdown: async () => machine.shutdown(),
  };
}
