import type { Journal, Call, Reply } from "./core";
export type { Journal, Call, Reply };

export interface Binding {
    name: string;
    description: string;
    usage: string;
    package: string;
    path: string;
    graphical?: boolean;
    flags?: Record<string, string>;
    subcommands?: Record<string, string>;
    sources?: string[];
}

export interface Candidate {
    value: string;
    description: string;
    start: number;
}

export interface CompletionSource {
    command: string;
    source: string;
    description: string;
}

export interface Config {
    cwd: string;
    env: Record<string, string>;
    args?: string[];
    bindings: Binding[];
    interactive?: boolean;
}

export interface Editor {
    line: string;
    cursor: number;
    browse?: number;
    draft: string;
    prompt: string;
}

export interface Piece {
    kind: Quoting;
    value: string;
}

export interface Prompt {
    settings: Record<string, Setting>;
    warning: string;
}

export interface Run {
    line: string;
    origin: Origin;
    statements: Statement[];
    index: number;
    stage: Stage;
    started: number;
    aborted: boolean;
    killed: boolean;
}

export interface Settings {
    aliases: Record<string, Word[]>;
    history: string[];
    completions: CompletionSource[];
    saveHistory: boolean;
}

export interface Source {
    path: string;
    text: string;
}

export interface State {
    cwd: string;
    env: Record<string, string>;
    args: string[];
    bindings: Binding[];
    interactive: boolean;
    settings: Settings;
    prompt: Prompt;
    status: number;
    duration: number;
    editor: Editor;
    queue: Key[];
    job: Job;
    journal: Journal;
    exited: boolean;
}

export interface Statement {
    after: Operator;
    words: Word[];
}

export interface Word {
    start: number;
    pieces: Piece[];
}

export type Effect = { call: { request: number; call: Call } } | { stdout: { text: string } } | { stderr: { text: string } } | "ready" | { exit: { code: number } } | { executed: { status: number } } | { completed: { candidates: Candidate[] } } | { suggested: { line: string } } | { located: { binding?: Binding; manual: string } };

export type Job = "idle" | "load" | "prompt" | { complete: { line: string; cursor: number; origin: Origin } } | { run: Run };

export type Key = { data: string } | "cancel";

export type Message = "start" | { data: { data: string } } | "interrupt" | { resize: { columns: number; rows: number } } | { execute: { line: string } } | { complete: { line: string; cursor: number } } | { suggest: { prefix: string } } | { locate: { name: string } } | { bind: { bindings: Binding[] } } | { replied: { request: number; reply: Reply } } | { failed: { request: number; error: string } };

export type Operator = ";" | "&&" | "||";

export type Origin = "editor" | "caller" | "args";

export type Quoting = "bare" | "quoted" | "variable";

export type Setting = boolean | number | string;

export type Stage = "begin" | "statement" | "end";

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
