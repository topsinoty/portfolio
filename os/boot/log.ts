import { messageOf } from "../../packages/foundation/src/index.ts";

export interface BootLog {
  step(label: string, run: () => Promise<Done>): Promise<void>;
  lines(): ReadonlyArray<string>;
}
export interface Done {
  readonly bytes?: number;
  readonly detail?: string;
}

function size(bytes: number) {
  return bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${String(Math.max(1, Math.round(bytes / 1024)))} KB`;
}

export function createBootLog(status: HTMLElement): BootLog {
  const list = document.createElement("ol");
  const lines: Array<string> = [];

  list.className = "boot-steps";
  status.replaceChildren(list);

  return {
    lines: () => lines,
    async step(label, run) {
      const item = document.createElement("li");
      const started = performance.now();

      item.textContent = `${label}…`;
      list.append(item);

      try {
        const done = await run();
        const elapsed = `${String(Math.round(performance.now() - started))} ms`;

        const facts = [
          done.detail,
          done.bytes === undefined ? undefined : size(done.bytes),
          elapsed,
        ];

        const line = `${label}: ${facts.filter(Boolean).join(", ")}`;

        item.textContent = line;
        item.dataset["state"] = "done";
        lines.push(line);
      } catch (error) {
        const line = `${label} failed: ${messageOf(error)}`;

        item.textContent = line;
        item.dataset["state"] = "failed";
        lines.push(line);
        throw error;
      }
    },
  };
}
