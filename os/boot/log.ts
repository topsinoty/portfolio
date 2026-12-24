import type { Done, Source } from "~/boot/types";
import { messageOf } from "~/lib/runtime/core";
import { JournalScreen, type JournalEntry } from "~/boot/display/journal";

function size(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

export class BootLog {
  readonly #screen = new JournalScreen();
  readonly #entries: Array<JournalEntry> = [];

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

  constructor(status: HTMLElement) {
    this.#screen.entries = [];
    status.append(this.#screen);
  }

  #show(entry: JournalEntry, place = this.#entries.length) {
    this.#entries[place] = entry;
    this.#screen.entries = [...this.#entries];
  }

  lines(): ReadonlyArray<string> {
    return this.#entries.filter(({ state }) => state !== "running").map(({ text }) => text);
  }

  note(line: string) {
    this.#show({ text: line });
  }

  async step(label: string, run: () => Promise<Done>) {
    const started = performance.now();
    const place = this.#entries.length;

    this.#show({
      text: `${label}…`,
      state: "running",
    });

    try {
      const done = await run();
      const elapsed = `${String(Math.round(performance.now() - started))} ms`;
      const facts = [done.detail, done.bytes === undefined ? undefined : size(done.bytes), elapsed];

      this.#show(
        {
          text: `${label}: ${facts.filter(Boolean).join(", ")}`,
          state: "done",
        },
        place,
      );
    } catch (error) {
      this.#show(
        {
          text: `${label} failed: ${messageOf(error)}`,
          state: "failed",
        },
        place,
      );

      throw error;
    }
  }
}
