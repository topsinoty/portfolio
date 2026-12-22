export interface CoreConfig {
    capacity?: number;
}

export interface CoreState {
    capacity: number;
    lines: string[];
    watchers: WatchState[];
}

export interface CursorKeys {
    up: string;
    down: string;
    right: string;
    left: string;
    home: string;
    end: string;
    forwardDelete: string;
}

export interface DirectoryEntry {
    name: string;
    type: Kind;
    size: number;
}

export interface FileInfo {
    type: Kind;
    size: number;
}

export interface FsStatus {
    backend: Backend;
    revision: number;
    readOnly: boolean;
    reason?: string;
    error?: string;
    freeBytes?: number;
    label?: string;
}

export interface Journal {
    known: [Call, Outcome][];
    wanted: Call[];
    pending: Record<number, Call>;
    detached: number[];
    last: number;
}

export interface Pulse {
    resident: number;
    heap?: number;
}

export interface TerminalConstants {
    escapeCode: string;
    csi: string;
    rubout: string;
    backspaceKey: string;
    cursorKeys: CursorKeys;
}

export interface WatchPolicy {
    interval: number;
    deadline: number;
    budget: number;
}

export interface WatchState {
    id: number;
    policy: WatchPolicy;
    token: number;
    deadline: boolean;
}

export interface Workspace {
    baseRelease: string;
    changes: number;
    backend: Backend;
}

export type Backend = "memory" | "http" | "opfs" | "indexeddb";

export type Call = "status" | { stat: { path: string } } | { read: { path: string } } | { list: { path: string } } | { write: { path: string; bytes: Uint8Array } } | "workspace" | "clock" | { spawn: { path: string; args: string[]; cwd: string; env: Record<string, string>; graphical: boolean } } | { wait: { pid: number } } | { kill: { pid: number } } | { chdir: { path: string } };

export type Change = { type: "write"; path: string; value: Uint8Array } | { type: "mkdir"; path: string } | { type: "remove"; path: string };

export type CoreEffect = { path: { value: string } } | { flag: { value: boolean } } | { compared: { value: number } } | { canonicalized: { value: string } } | { terminalConstants: { value: TerminalConstants } } | { logRecord: { level: string; message: string } } | { lines: { value: string[] } } | { size: { value: number } } | { failed: { error: string } } | { watch: { effect: WatchEffect } };

export type CoreMessage = { normalize: { input: string; cwd?: string } } | { isFilePath: { path: string } } | { expandHome: { path: string; home: string } } | { parentOf: { path: string } } | { nameOf: { path: string } } | { isWithin: { path: string; root: string } } | { comparePaths: { left: string; right: string } } | { compareNames: { left: string; right: string } } | { canonicalize: { value: string } } | "terminal" | { controlKey: { letter: string } } | { isDigits: { value: string } } | { contentType: { path: string } } | { formatLog: { level: string; fields: string[] } } | { bufferWrite: { level: string; message: string } } | "bufferLines" | { checkFingerprint: { actualHash: string; expectedHash: string; actualSize: number; expectedSize: number } } | { checkLimit: { current: number; chunk: number; maximum: number } } | { watch: { command: WatchCommand } };

export type Edit = Change | Operation;

export type Fault = "hung" | "memory" | "crash";

export type Kind = "directory" | "file";

export type Operation = { type: "rename"; path: string; to: string } | { type: "restore"; path: string };

export type Outcome = { replied: Reply } | { failed: string };

export type Reply = { status: FsStatus } | { info: FileInfo | undefined } | { bytes: Uint8Array } | { entries: DirectoryEntry[] } | { revision: number } | { workspace: Workspace } | { clock: { now: number; time: string } } | { spawned: { pid: number; ready?: boolean } } | { exited: { code: number } } | { cwd: string } | "done";

export type WatchCommand = { start: { id: number; policy: WatchPolicy } } | { timer: { id: number; token: number } } | { pong: { id: number; token: number; pulse: Pulse } } | { crash: { id: number; token: number } } | { stop: { id: number } };

export type WatchEffect = { ping: { id: number; token: number } } | { schedule: { id: number; token: number; delay: number } } | { cancel: { id: number; token: number } } | { failed: { id: number; reason: Fault } } | { stopped: { id: number } } | { rejected: { id: number; error: string } };

export class CoreInstance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: CoreConfig);
    static restore(state: CoreState): CoreInstance;
    save(): CoreState;
    step(message: CoreMessage): CoreEffect[];
}

export declare function create(config: ConstructorParameters<typeof CoreInstance>[0]): CoreInstance;
export declare function restore(state: Parameters<typeof CoreInstance.restore>[0]): CoreInstance;
