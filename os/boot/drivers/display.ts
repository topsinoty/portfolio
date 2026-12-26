import type { Link } from "~/lib/runtime/core";
import { link } from "~/lib/runtime/core/port";
import { implemented } from "~/lib/runtime/distro";
import { remoteFiles, type FileMethods, type RemoteFiles } from "~/lib/runtime/filesystem";
import type { SystemEvent } from "~/lib/runtime/kernel";
import type { Control, Frame } from "~/lib/runtime/ports";
import type { Display, System } from "~/boot/display/types";
import { createDisplay } from "~/boot/display/display";
import { loadStyles, pageParts } from "~/boot/display/page";
import { showJournal } from "~/boot/display/journal";
import { Surfaces } from "~/boot/display/surfaces";
import { surfaceCalls } from "~/boot/drivers/surface-calls";
import type { BootSettings, Running } from "~/boot/types";

export const displayServices = implemented(
  surfaceCalls(() => {
    throw new Error("UNAVAILABLE");
  }),
  "display",
);

export type DisplayParts = Readonly<{
  kernel: Promise<Link<Control>>;
  undo: Running["undo"];
  settings: BootSettings;
  exit: () => Promise<void>;
}>;

export function displayServer(parts: DisplayParts) {
  type Started = Readonly<{ display: Display; files: RemoteFiles; surfaces: Surfaces }>;

  const listeners = new Set<(event: SystemEvent) => void>();
  const opened = Promise.withResolvers<RemoteFiles>();
  const state: { frame?: Frame; started?: Started } = {};
  const journal = showJournal(parts.settings.status);

  parts.undo.push(async () => {
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        parts.settings.button.focus();
      }
    }

    parts.settings.button.focus();
  });

  function started() {
    if (!state.started) {
      throw new Error("UNAVAILABLE");
    }

    return state.started;
  }

  async function readFile(path: string) {
    const { fs } = await opened.promise;

    return fs.read(path);
  }

  async function start() {
    const kernel = await parts.kernel;
    const first = await kernel.remote.snapshot();
    const client = link<FileMethods>(await kernel.remote.files());
    const files = remoteFiles(() => client, first.storage);

    parts.undo.push(() => {
      client.close();
    });
    opened.resolve(files);

    const system: System = {
      snapshot: () => (state.frame ?? first).state,
      subscribe(listener) {
        listeners.add(listener);

        return () => {
          listeners.delete(listener);
        };
      },
    };

    const surfaces = new Surfaces((pid, input) => {
      kernel.send("deliver", pid, { tag: "input", val: input });
    });
    const styles = await loadStyles();

    parts.undo.push(() => {
      styles.remove();
    });

    const display = createDisplay({
      system,
      fs: files.fs,
      surfaces,
      release: parts.settings.release,
      page: pageParts(),
      exit: parts.exit,
    });

    parts.undo.push(() => {
      display.dispose();
    });

    state.started = { display, files, surfaces };
  }

  return {
    journal,
    driver: {
      start,
      ...surfaceCalls(() => started().surfaces),
      choose: async (...parameters: Parameters<Display["choose"]>) =>
        started().display.choose(...parameters),
    },
    announce: (text: string) => {
      state.started?.display.announce(text);
    },
    file: readFile,
    changed: (event: SystemEvent, next: Frame) => {
      state.frame = next;
      state.started?.files.update(next.storage);

      if (event.kind === "exited") {
        state.started?.surfaces.exited(event.pid);
      }

      for (const listener of listeners) {
        listener(event);
      }
    },
  };
}
