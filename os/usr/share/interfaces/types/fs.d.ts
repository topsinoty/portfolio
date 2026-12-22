import type { DirectoryEntry, FileInfo, FsStatus, Backend, Change, Edit } from "./core";
export type { DirectoryEntry, FileInfo, FsStatus, Backend, Change, Edit };

export interface IndexedFile {
    path: string;
    size: number;
}

export interface State {
    index: IndexedFile[];
    directories?: string[];
    changes?: Change[];
    revision?: number;
    readOnly?: boolean;
    error?: string;
    backend?: Backend;
    reason?: string;
}

export type Answer = { bytes: Uint8Array } | { info: FileInfo | undefined } | { entries: DirectoryEntry[] } | { paths: string[] } | { revision: number } | { status: FsStatus } | { indexed: boolean } | { changes: Change[] };

export type Effect = { reply: { request: number; answer: Answer } } | { rejected: { request: number; error: string } } | { fetch: { path: string } } | { persist: { request: number; expected: number; revision: number; changes: Change[] } } | { transactionBegun: { id: number } } | { transactionValue: { id: number; value: Uint8Array | undefined } } | { transactionChanged: { id: number } } | { transactionEdits: { id: number; revision: number; edits: Edit[] } } | { transactionDropped: { id: number } };

export type Message = { read: { request: number; path: string; revision?: number } } | { stat: { request: number; path: string } } | { list: { request: number; path: string } } | { paths: { request: number; revision?: number } } | { status: { request: number } } | { changes: { request: number } } | { indexed: { request: number; path: string } } | { reset: { request: number; expected: Change[]; ignored: string } } | { commit: { request: number; expected: number; edits: Edit[] } } | { filled: { path: string; bytes: Uint8Array } } | { unavailable: { path: string; error: string } } | { persisted: { request: number } } | { unsaved: { request: number; error: string } } | { beginTransaction: { id: number; revision: number; entries: [string, Uint8Array][] } } | { readTransaction: { id: number; path: string } } | { writeTransaction: { id: number; path: string; value: Uint8Array } } | { removeTransaction: { id: number; path: string } } | { takeTransaction: { id: number } } | { dropTransaction: { id: number } };

export class Instance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: State);
    static restore(state: State): Instance;
    save(): State;
    step(message: Message): Effect[];
}

export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
