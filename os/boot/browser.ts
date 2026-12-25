import { runtimeSchema } from "~/boot/schema";
import { decode, type Link } from "~/lib/runtime/core";
import { moduleUrl, releaseFiles } from "~/lib/runtime/layout";
import type { Control } from "~/lib/runtime/ports";
import { Loader } from "~/boot/loader";
import { powerOn } from "~/boot/machine";
import type { BootSettings, Running } from "~/boot/types";
import { BootLog } from "~/boot/log";
import { drivers } from "~/boot/drivers";
import { fetchBytes, network } from "~/boot/drivers/network";
import { storageDriver } from "~/boot/drivers/storage";
import { displayServer } from "~/boot/drivers/display";
import { installedModules } from "~/boot/drivers/installed";
import { installedFile } from "~/lib/runtime/installed";

export type MachineParts = Readonly<{
  root: string;
  run: Running;
  settings: BootSettings;
  exit: () => Promise<void>;
}>;

export async function startMachine({ root, run, settings, exit }: MachineParts) {
  const kernel = Promise.withResolvers<Link<Control>>();
  const modules = Promise.withResolvers<(name: string) => Promise<unknown>>();

  const display = displayServer({
    exit,
    settings,
    kernel: kernel.promise,
    undo: run.undo,
    module: async (name) => (await modules.promise)(name),
  });

  const log = new BootLog(display.journal);
  const bytes = await fetchBytes(`${root}${releaseFiles.runtime}`);
  const runtime = runtimeSchema.parse(JSON.parse(decode(bytes)));

  const storage = storageDriver({ root, log, release: settings.release, undo: run.undo });
  const loader = new Loader(runtime.archive, {
    async read({ label }) {
      const item = runtime.archive.installed[label];

      if (item === undefined) {
        return fetchBytes(`${root}${moduleUrl(label)}`);
      }

      const linked = await kernel.promise;
      const layout = await linked.remote.layout();

      return display.file(installedFile(layout.stateDir, item));
    },
    report: log.artifact,
    file: display.file,
  });

  modules.resolve(await installedModules(loader, run.undo));

  const machine = await powerOn(
    runtime.plan,
    {
      driver: drivers({ storage, network, display: display.driver }),
      terminal: display.terminal,
      changed: display.changed,
      report: display.announce,
      failed: display.announce,
      output: display.announce,
      journal: display.journal.journaled,
      load: loader.load,
      open(name, port, failed) {
        const worker = new Worker(`${root}${releaseFiles.host}`, { type: "module", name });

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
    log,
    journal: display.journal,
    plan: runtime.plan,
    shutdown: async () => machine.shutdown(),
  };
}
