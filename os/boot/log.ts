import type { Done, Source } from "~/boot/types";
import { messageOf } from "~/lib/runtime/core";

function size(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

export class BootLog {
  readonly #list = document.createElement("ol");
  readonly #lines: Array<string> = [];

  readonly artifact: Source["report"] = async (file, load) => {
    const start = performance.now();

    try {
      const module = await load();
      const elapsed = Math.round(performance.now() - start);

      this.#lines.push(`${file.label}: ${String(file.size)} bytes, ${String(elapsed)} ms`);

      return module;
    } catch (error) {
      throw new Error(`${file.label}: ${messageOf(error)}`, { cause: error });
    }
  };

  constructor(status: HTMLElement) {
    this.#list.className = "boot-steps";
    status.append(this.#list);
  }

  lines(): ReadonlyArray<string> {
    return this.#lines;
  }

  note(line: string) {
    this.#lines.push(line);
  }

  async step(label: string, run: () => Promise<Done>) {
    const item = document.createElement("li");
    const started = performance.now();

    item.textContent = `${label}…`;
    this.#list.append(item);

    try {
      const done = await run();
      const elapsed = `${String(Math.round(performance.now() - started))} ms`;
      const facts = [done.detail, done.bytes === undefined ? undefined : size(done.bytes), elapsed];
      const line = `${label}: ${facts.filter(Boolean).join(", ")}`;

      item.textContent = line;
      item.dataset["state"] = "done";
      this.#lines.push(line);
    } catch (error) {
      const line = `${label} failed: ${messageOf(error)}`;

      item.textContent = line;
      item.dataset["state"] = "failed";
      this.#lines.push(line);
      throw error;
    }
  }
}
