import * as z from "zod/mini";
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
import { createCompositor } from "~/boot/compositor";
import { Transcripts } from "~/boot/transcripts";
import type { BootSettings, Running } from "~/boot/types";
import type { tty } from "@modules/tty@1";
import type { manager } from "@modules/window@1";

const opening = z.object({ program: z.string(), args: z.array(z.string()) });

function instantiable<T>() {
  return z.custom<T>(
    (value) => typeof value === "object" && Boolean(value) && "Instance" in new Object(value),
  );
}

const terminalModule = z.object({ tty: instantiable<typeof tty>() });

const windowModule = z.object({ manager: instantiable<typeof manager>() });

type Started = Readonly<{ display: Display; files: RemoteFiles; reload: () => Promise<unknown> }>;

const windowCalls = {
  async "window@1.open"(started: Started, parameters: unknown) {
    const { program, args } = opening.parse(parameters);

    return started.display.open(program, args);
  },
  async "window@1.reload"(started: Started) {
    return started.reload();
  },
};

export const displayServices = implemented(windowCalls, "display");

export type DisplayParts = Readonly<{
  kernel: Promise<Link<Control>>;
  undo: Running["undo"];
  settings: BootSettings;
  exit: () => Promise<void>;
  module: (name: string) => Promise<unknown>;
}>;

export function displayServer(parts: DisplayParts) {
  const listeners = new Set<(event: SystemEvent) => void>();
  const transcripts = Promise.withResolvers<Transcripts>();
  const screen = Promise.withResolvers<Display>();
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

    const [terminalLoaded, windowLoaded] = await Promise.all([
      parts.module("tty@1"),
      parts.module("window@1"),
    ]);
    const terminal = terminalModule.parse(terminalLoaded).tty;
    const windows = windowModule.parse(windowLoaded).manager;

    transcripts.resolve(await Transcripts.open(kernel, terminal));

    const system: System = {
      snapshot: () => (state.frame ?? first).state,
      subscribe(listener) {
        listeners.add(listener);

        return () => {
          listeners.delete(listener);
        };
      },
    };

    const compositor = await createCompositor(windows, kernel, system, files.fs);
    const styles = await loadStyles();

    parts.undo.push(() => {
      styles.remove();
    });

    const display = createDisplay({
      system,
      fs: files.fs,
      windows: compositor.windows,
      release: parts.settings.release,
      page: pageParts(),
      commands: async () => kernel.remote.commands(),
      exit: parts.exit,
      tty: terminal,
    });

    parts.undo.push(() => {
      display.dispose();
    });

    state.started = { display, files, reload: async () => compositor.reload() };

    screen.resolve(display);
  }

  return {
    journal,
    driver: {
      start,
      "window@1.open": async (parameters: unknown) =>
        windowCalls["window@1.open"](started(), parameters),
      "window@1.reload": async () => windowCalls["window@1.reload"](started()),
      choose: async (...parameters: Parameters<Display["choose"]>) =>
        started().display.choose(...parameters),
    },
    announce: (text: string) => {
      state.started?.display.announce(text);
    },
    file: readFile,
    terminal: (pid: number, window: string | undefined, port: MessagePort) => {
      void (async () => {
        const [display, transcript] = await Promise.all([screen.promise, transcripts.promise]);

        await display.showTerminal(pid, port, transcript.get(window));
      })();
    },
    changed: (event: SystemEvent, next: Frame) => {
      state.frame = next;
      state.started?.files.update(next.storage);

      for (const listener of listeners) {
        listener(event);
      }
    },
  };
}
