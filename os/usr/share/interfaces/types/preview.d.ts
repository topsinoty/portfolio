export interface Config {}

export interface Session {
    generation: number;
    seen: number;
}

export interface State {
    sessions: Record<string, Session>;
}

export type Effect = { put: { key: string; bytes: Uint8Array } } | { get: { key: string } } | { drop: { prefix: string } } | { save: { sessions: Record<string, Session> } } | { stored: { generation: number } } | { refused: { reason: string } } | "discarded" | "missing" | { address: { session: string; generation: number; path: string } } | { base: { path: string } } | { headers: { headers: Record<string, string> } } | { host: { asset: HostAsset; status: number; headers: Record<string, string>; body: string } } | { linkPolicy: { remove_attributes: string[] } };

export type HostAsset = "page" | "host" | "sw" | "missing";

export type Message = { deliver: { session: string; generation: number; files: Array<[string, Uint8Array]>; now: number } } | { read: { pathname: string; now: number } } | { address: { pathname: string } } | { discard: { session: string } } | { sweep: { now: number } } | { base: { session: string; generation: number } } | { headers: { site: string } } | { host: { site: string; pathname: string } } | "linkPolicy";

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
