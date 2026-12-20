export type EditorStatus = "empty" | "saved" | "pending" | "memory" | "failed" | "read-only";

export type SaveResult = Readonly<{
  status: "saved" | "memory" | "failed";
  revision?: number;
  error?: string;
}>;

export type Problem = Readonly<{
  line: number;
  column: number;
  message: string;
}>;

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

export interface State {
  path?: string;
  line: number;
  value: string;
  status: EditorStatus;
  error: string;
  problems: ReadonlyArray<Problem>;
}

export type EditorDisplay = Omit<Editor, "open" | "setProblems">;

export interface EditorView {
  focus(): void;
  dispose(): void;
}
