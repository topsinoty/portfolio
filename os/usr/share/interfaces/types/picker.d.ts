export interface Config {
    entries: Entry[];
    recent: string;
}

export interface Entry {
    value: string;
    label: string;
    kind: string;
    description?: string;
}

export interface Match {
    entry: Entry;
    positions: number[];
}

export interface State {
    entries: Entry[];
    recent: Used[];
}

export interface Used {
    value: string;
    at: number;
}

export type Effect = { matches: { matches: Match[] } } | { recent: { text: string } };

export type Message = { filter: { query: string; limit: number } } | { remember: { value: string; at: number } };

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
