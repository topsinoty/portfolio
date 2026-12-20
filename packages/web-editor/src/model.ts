import { decode, encode, messageOf } from "../../foundation/src/index.ts";
import type { FileSystem } from "../../fs/src/index.ts";

export type EditorStatus = "empty" | "saved" | "pending" | "memory" | "failed" | "read-only";
export interface SaveResult {
  readonly status: "saved" | "memory" | "failed";
  readonly revision?: number;
  readonly error?: string;
}
export interface Problem {
  readonly line: number;
  readonly column: number;
  readonly message: string;
}
export interface Editor {
  open(path: string, line?: number): Promise<void>;
  path(): string | undefined;
  line(): number;
  setText(value: string): void;
  text(): string;
  status(): EditorStatus;
  error(): string | undefined;
  save(): Promise<SaveResult>;
  setProblems(problems: ReadonlyArray<Problem>): void;
  problems(): ReadonlyArray<Problem>;
  subscribe(listener: () => void): () => void;
}

interface State {
  path?: string;
  line: number;
  value: string;
  status: EditorStatus;
  error: string;
  problems: ReadonlyArray<Problem>;
}

const kernelRoots = ["/proc/", "/sys/", "/dev/"];

export function isKernelPath(path: string): boolean {
  return kernelRoots.some((root) => path.startsWith(root));
}

function savedStatus(fs: FileSystem): "saved" | "memory" {
  return fs.status().backend === "memory" ? "memory" : "saved";
}

export function createEditor(fs: FileSystem): Editor {
  const state: State = {
    line: 1,
    value: "",
    status: "empty",
    error: "",
    problems: [],
  };

  const listeners = new Set<() => void>();

  function change(next: Partial<State>) {
    Object.assign(state, next);

    for (const listener of listeners) {
      listener();
    }
  }

  return {
    async open(path, line = 1) {
      const info = await fs.stat(path);
      const isReadOnly = isKernelPath(path) || fs.status().readOnly;

      if (info?.type === "directory") {
        throw new Error(`${path} is a folder. Open a file inside it.`);
      }

      const value = info ? decode(await fs.read(path)) : "";

      change({
        path,
        line,
        value,
        error: "",
        problems: [],
        status: isReadOnly ? "read-only" : savedStatus(fs),
      });
    },
    path: () => state.path,
    line: () => state.line,
    setText(value) {
      if (state.status === "read-only" || state.path === undefined) {
        throw new Error("READ_ONLY");
      }

      change({
        value,
        status: "pending",
      });
    },
    text: () => state.value,
    status: () => state.status,
    error: () => (state.error === "" ? undefined : state.error),
    async save() {
      if (state.path === undefined || state.status === "read-only") {
        return {
          status: "failed",
          error: "READ_ONLY",
        };
      }

      try {
        const revision = await fs.write(state.path, encode(state.value));
        const status = savedStatus(fs);

        change({
          status,
          error: "",
        });

        return {
          status,
          revision,
        };
      } catch (error) {
        const message = messageOf(error);

        change({
          status: "failed",
          error: message,
        });

        return {
          status: "failed",
          error: message,
        };
      }
    },
    setProblems(problems) {
      change({ problems });
    },
    problems: () => state.problems,
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}
