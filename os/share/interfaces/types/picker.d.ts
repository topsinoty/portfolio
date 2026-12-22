export interface App {
    command: string;
    name?: string;
    description?: string;
    graphical?: boolean;
    hidden?: boolean;
}

export interface Config {
    home: string;
    recent: string;
}

export interface Entry {
    value: string;
    label: string;
    kind: string;
    description?: string;
}

export interface Item {
    name: string;
    directory: boolean;
}

export interface Match {
    entry: Entry;
    positions: number[];
}

export interface Settings {
    paths: string[];
    lines: number;
    position: Position;
}

export interface Source {
    path: string;
    text: string;
}

export interface State {
    home: string;
    entries: Entry[];
    recent: Used[];
    settings: Settings;
    walk: Walk;
    apps?: App[];
}

export interface Used {
    value: string;
    at: number;
}

export interface Walk {
    pending: string[];
    found: string[];
}

export type Effect = { read: { paths: string[] } } | { settings: { settings: Settings; problems: string[] } } | { list: { paths: string[] } } | { apps: { path: string } } | { found: { count: number } } | { matches: { matches: Match[] } } | { recent: { text: string } } | { print: { text: string } } | { launch: { program: string; args: string[] } };

export type Message = "load" | { configure: { sources: Source[] } } | { walk: { roots: string[] } } | { listed: { listings: Item[][] } } | { apps: { sources: Source[] } } | { filter: { query: string; limit: number } } | { choose: { value: string; at: number; print: boolean } };

export type Position = "top" | "centre";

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
