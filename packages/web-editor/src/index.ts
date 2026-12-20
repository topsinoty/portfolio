import type { FsAdapter } from "../../fs/src/index.ts";

export type EditorStatus = "closed" | "saved" | "pending" | "failed";
export interface SaveResult {
  readonly status: "saved" | "failed";
  readonly revision?: number;
  readonly error?: string;
}
export interface Editor {
  open(path: string): void;
  setText(value: string): void;
  text(): string;
  status(): EditorStatus;
  save(): Promise<SaveResult>;
}

function isWritable(path: string): boolean {
  return !path.startsWith("/proc/") && !path.startsWith("/sys/") && !path.startsWith("/dev/");
}

export function createEditor(fs: FsAdapter): Editor {
  let path: string | undefined;
  let value = "";
  let state: EditorStatus = "closed";

  return {
    open(nextPath) {
      if (!isWritable(nextPath)) {
        throw new Error("READ_ONLY");
      }

      path = nextPath;
      value = "";
      state = "saved";
    },
    setText(nextValue) {
      if (!path) {
        throw new Error("EDITOR_CLOSED");
      }

      value = nextValue;
      state = "pending";
    },
    text: () => value,
    status: () => state,
    async save() {
      if (!path) {
        return {
          status: "failed",
          error: "EDITOR_CLOSED",
        };
      }

      try {
        const transaction = await fs.begin();

        transaction.write(path, new TextEncoder().encode(value));
        const revision = await transaction.commit();

        state = "saved";

        return {
          revision,
          status: "saved",
        };
      } catch (error) {
        state = "failed";

        return {
          status: "failed",
          error: error instanceof Error ? error.message : "SAVE_FAILED",
        };
      }
    },
  };
}
