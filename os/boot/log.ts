import type { Done, Source } from "~/boot/types";
import { messageOf, type Link } from "~/lib/runtime/core";
import type { Control } from "~/lib/runtime/ports";
import type { Journal, JournalEntry } from "~/boot/display/journal";

function size(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

export class BootLog {
  readonly #screen: Pick<Journal, "pending" | "running">;
  readonly #waiting: Array<string> = [];
  #kernel: Link<Control> | undefined;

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

  constructor(screen: Pick<Journal, "pending" | "running">) {
    this.#screen = screen;
  }

  connect(kernel: Link<Control>) {
    this.#kernel = kernel;
    kernel.send("log", this.#waiting.splice(0));
  }

  note(line: string, state?: JournalEntry["state"]) {
    this.#screen.pending(state === undefined ? { text: line } : { text: line, state });

    if (this.#kernel) {
      this.#kernel.send("log", [line]);
    } else {
      this.#waiting.push(line);
    }
  }

  async step(label: string, run: () => Promise<Done>) {
    const started = performance.now();

    this.#screen.running(label);

    try {
      const done = await run();
      const elapsed = `${String(Math.round(performance.now() - started))} ms`;
      const facts = [done.detail, done.bytes === undefined ? undefined : size(done.bytes), elapsed];

      this.#screen.running();
      this.note(`${label}: ${facts.filter(Boolean).join(", ")}`);
    } catch (error) {
      this.#screen.running();
      this.note(`${label} failed: ${messageOf(error)}`, "failed");
      throw error;
    }
  }
}
