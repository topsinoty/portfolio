export interface Archive {
    url: string;
    size: number;
    sha256: string;
}

export interface CatalogEntry extends Descriptor, Archive {}

export interface Config {}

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

export interface Definition {
    name: string;
    version: string;
    access: Access;
    description: string;
    exports: string[];
    methods?: Record<string, DefinitionMethod>;
    events?: Record<string, DefinitionEvent>;
}

export interface DefinitionEvent {
    data: string;
}

export interface DefinitionMethod {
    params?: Record<string, string>;
    result?: string;
}

export interface Descriptor {
    id: string;
    version: string;
    format: PackageFormat;
    entry: string;
    provides: string[];
    requires?: string[];
    uses?: string[];
    commands?: string[];
    memory?: string;
    read?: string[];
    write?: string[];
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

export interface Lock {
    version: 1;
    kind: LockKind;
    packages: CatalogEntry[];
}

export interface Packages {
    boot: string[];
    build: string[];
    sources?: Record<string, Source>;
}

export interface Pulse {
    resident: number;
    heap?: number;
}

export interface Release extends Archive {
    id: string;
    version: string;
}

export interface SourceSpec {
    url: string;
    version?: string;
}

export interface State {}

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

export type Access = "system" | "open" | "declared" | "ask";

export type Backend = "memory" | "http" | "opfs" | "indexeddb";

export type Call = "status" | { stat: { path: string } } | { read: { path: string } } | { list: { path: string } } | { write: { path: string; bytes: Uint8Array } } | "workspace" | "clock" | { spawn: { path: string; args: string[]; cwd: string; env: Record<string, string> } } | { wait: { pid: number } } | { kill: { pid: number } } | { chdir: { path: string } };

export type Change = { type: "write"; path: string; value: Uint8Array } | { type: "mkdir"; path: string } | { type: "remove"; path: string };

export type CoreEffect = { path: { value: string } } | { flag: { value: boolean } } | { compared: { value: number } } | { canonicalized: { value: string } } | { terminalConstants: { value: TerminalConstants } } | { logRecord: { level: string; message: string } } | { lines: { value: string[] } } | { size: { value: number } } | { failed: { error: string } } | { watch: { effect: WatchEffect } };

export type CoreMessage = { normalize: { input: string; cwd?: string } } | { isFilePath: { path: string } } | { expandHome: { path: string; home: string } } | { parentOf: { path: string } } | { nameOf: { path: string } } | { isWithin: { path: string; root: string } } | { comparePaths: { left: string; right: string } } | { compareNames: { left: string; right: string } } | { canonicalize: { value: string } } | "terminal" | { controlKey: { letter: string } } | { isDigits: { value: string } } | { contentType: { path: string } } | { formatLog: { level: string; fields: string[] } } | { bufferWrite: { level: string; message: string } } | "bufferLines" | { checkFingerprint: { actualHash: string; expectedHash: string; actualSize: number; expectedSize: number } } | { checkLimit: { current: number; chunk: number; maximum: number } } | { watch: { command: WatchCommand } };

export type Edit = Change | Operation;

export type Effect = { resolved: { result: string } } | { parsed: { item: Metadata } } | { packageKey: { key: string } } | { linked: { result: string } } | { validated: { valid: boolean } } | { failed: { error: string } } | { modulePlan: { result: string } } | { importsAllowed: { allowed: boolean } } | { sourceAddress: { address: string | undefined } } | { packed: { bytes: Uint8Array } } | { unpacked: { files: [string, Uint8Array][] } };

export type Fault = "hung" | "memory" | "crash";

export type Kind = "directory" | "file";

export type LockKind = "boot" | "build";

export type Message = { resolve: { request: string } } | { parse: { kind: string; value: string } } | { verifyLock: { expected: string; bytes: number[] } } | { packageKey: { id: string; version: string } } | { link: { request: string } } | { validate: { kind: string; value: string } } | { modulePlan: { request: string } } | { checkImports: { declared: string[]; actual: string[] } } | { sourceAddress: { source: Source; pinned: string | undefined } } | { acceptRelease: { id: string; source: Source; record: string } } | { catalog: { release: Release; descriptor: Descriptor } } | { pack: { files: [string, Uint8Array][] } } | { unpack: { bytes: Uint8Array } };

export type Metadata = { descriptor: Descriptor } | { catalogEntry: CatalogEntry } | { release: Release } | { packages: Packages } | { lock: Lock } | { definition: Definition };

export type Operation = { type: "rename"; path: string; to: string } | { type: "restore"; path: string };

export type Outcome = { replied: Reply } | { failed: string };

export type PackageFormat = "js-module" | "js" | "html" | "wasm" | "component";

export type Reply = { status: FsStatus } | { info: FileInfo | undefined } | { bytes: Uint8Array } | { entries: DirectoryEntry[] } | { revision: number } | { workspace: Workspace } | { clock: { now: number; time: string } } | { spawned: { pid: number } } | { exited: { code: number } } | { cwd: string } | "done";

export type Source = string | SourceSpec;

export type WatchCommand = { start: { id: number; policy: WatchPolicy } } | { timer: { id: number; token: number } } | { pong: { id: number; token: number; pulse: Pulse } } | { crash: { id: number; token: number } } | { stop: { id: number } };

export type WatchEffect = { ping: { id: number; token: number } } | { schedule: { id: number; token: number; delay: number } } | { cancel: { id: number; token: number } } | { failed: { id: number; reason: Fault } } | { stopped: { id: number } } | { rejected: { id: number; error: string } };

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
