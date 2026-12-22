export interface Cell {
    char: string;
    style: string;
}

export interface Config {
    kind: TtyMode;
    columns?: number;
    rows?: number;
}

export interface Frame {
    dropped: number;
    total: number;
    lines: Line[];
}

export interface Grid {
    lines: Cell[][];
    columns: number;
    rows: number;
    row: number;
    column: number;
    style: string[];
    styleKey: string;
    dropped: number;
    changed: number[];
    pending: string;
}

export interface Line {
    index: number;
    before: Run[];
    cursor?: string;
    after: Run[];
}

export interface Run {
    text: string;
    style: string;
}

export interface State {
    terminal?: TerminalState;
    transcript?: TranscriptState;
}

export interface TerminalState {
    grid: Grid;
    drawn: number;
    cursorRow: number | undefined;
}

export interface TranscriptState {
    entries: [string, string][];
}

export type Effect = { changed: { visible: string } } | { frame: Frame } | { input: { data: string } } | "interrupt" | { replayed: { text: string } };

export type Message = { write: { text: string } } | { resize: { columns: number; rows: number } } | "draw" | { key: { key: string; ctrl: boolean; alt: boolean; meta: boolean; selection: boolean } } | { paste: { text: string } } | { record: { key: string; text: string } } | { replay: { key: string } };

export type TtyMode = "terminal" | "transcript";

export class Instance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: Config);
    static restore(state: State): Instance;
    save(): State;
    step(message: Message): Effect[];
}

export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
