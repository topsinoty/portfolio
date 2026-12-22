import type { Call, Reply } from "./core";
export type { Call, Reply };

export interface Config {}

export interface Problem {
    line: number;
    column: number;
    message: string;
}

export interface State {
    path?: string;
    line: number;
    value: string;
    status: Status;
    error?: string;
    problems: Problem[];
}

export type Effect = { call: { request: number; call: Call } } | { render: State } | { opened: { path: string } } | { refused: { path: string; error: string } } | { saved: { status: Status } };

export type Message = { open: { path: string; line?: number } } | { edit: { value: string } } | "save" | { problems: { problems: Problem[] } } | { replied: { request: number; reply: Reply } } | { failed: { request: number; error: string } };

export type Status = "empty" | "saved" | "pending" | "memory" | "failed" | "read-only";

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
