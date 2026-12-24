import type { Done, Source } from "~/boot/types";
import { messageOf, type Link } from "~/lib/runtime/core";
import type { Control } from "~/lib/runtime/ports";
import { JournalScreen, type JournalEntry } from "~/boot/display/journal";

function size(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

export class BootLog {
  readonly #screen = new JournalScreen();
  readonly #journal: Array<JournalEntry> = [];
  readonly #waiting: Array<string> = [];
  readonly #unechoed: Array<JournalEntry> = [];
  #current: Array<JournalEntry> = [];
  #kernel: Link<Control> | undefined;
  #isOpen = true;

  readonly artifact: Source["report"] = async (file, load) => {
    const start = performance.now();

    try {
      const module = await load();
      const elapsed = Math.round(performance.now() - start);

      this.note(`${file.label}: ${String(file.size)} bytes, ${String(elapsed)} ms`);

      return module;
    } catch (error) {
      throw new Error(`${file.label}: ${messageOf(error)}`, { cause: error });
    }
  };

  readonly journaled = (line: string) => {
    if (!this.#isOpen) {
      return;
    }

    const at = this.#unechoed.findIndex(({ text }) => text === line);

    if (at !== -1) {
      this.#unechoed.splice(at, 1);
    }

    this.#journal.push({ text: line });
    this.#draw();
  };

  constructor(status: HTMLElement) {
    this.#screen.entries = [];
    status.append(this.#screen);
  }

  #draw() {
    this.#screen.entries = [...this.#journal, ...this.#unechoed, ...this.#current];
  }

  connect(kernel: Link<Control>) {
    this.#kernel = kernel;
    kernel.send("log", this.#waiting.splice(0));
  }

  finish() {
    this.#isOpen = false;
  }

  note(line: string, state?: JournalEntry["state"]) {
    this.#unechoed.push(
      state === undefined
        ? { text: line }
        : {
            text: line,
            state,
          },
    );

    if (this.#kernel) {
      this.#kernel.send("log", [line]);
    } else {
      this.#waiting.push(line);
    }
  }

  async step(label: string, run: () => Promise<Done>) {
    const started = performance.now();

    this.#current = [
      {
        text: `${label}…`,
        state: "running",
      },
    ];

    this.#draw();

    try {
      const done = await run();
      const elapsed = `${String(Math.round(performance.now() - started))} ms`;
      const facts = [done.detail, done.bytes === undefined ? undefined : size(done.bytes), elapsed];

      this.#current = [];
      this.note(`${label}: ${facts.filter(Boolean).join(", ")}`);
    } catch (error) {
      this.#current = [];
      this.note(`${label} failed: ${messageOf(error)}`, "failed");
      throw error;
    } finally {
      this.#draw();
    }
  }
}
