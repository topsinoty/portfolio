export interface Config {
    home: string;
    version: string;
    now: number;
}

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

export interface CustomMount {
    path: string;
    backend: string;
    readOnly: boolean;
}

export interface Details {
    pid: number;
    parentPid: number;
    name: string;
    package: string;
    version: string;
    state: ProcessState;
    args: string[];
    startedAt: number;
    cwd: string;
    timers: number;
    window?: string;
    declaredMemory?: string;
    measuredBytes?: number;
}

export interface Device {
    name: string;
    pids: number[];
}

export interface DirectoryEntry {
    name: string;
    type: Kind;
    size: number;
}

export interface Executable {
    name: string;
    package: string;
    version: string;
    kind: ProgramKind;
    memory?: string | undefined;
}

export interface Exit {
    pid: number;
    reason: Reason;
    code: number;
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

export interface Grants {
    system?: boolean;
    canSpawn?: boolean;
    canManage?: boolean;
    canChdir?: boolean;
    read?: readonly string[];
    write?: readonly string[];
    uses?: readonly string[];
}

export interface IndexedFile {
    path: string;
    size: number;
}

export interface InterfaceState {
    name: string;
    version: string;
    provider: string;
    access: Access;
    pids: number[];
    device?: string;
}

export interface Journal {
    known: [Call, Outcome][];
    wanted: Call[];
    pending: Record<number, Call>;
    detached: number[];
    last: number;
}

export interface Lease {
    name: string;
    pid: number;
    status: Status;
}

export interface MachineState {
    processes: Processes;
    home: string;
    mounts: string[];
    services: Services;
    sequence?: number;
    programs?: string[];
}

export interface MountRecord {
    path: string;
    source: string;
    writable: boolean;
}

export interface Process extends Details {
    handles: string[];
}

export interface Processes {
    active: Record<number, Task>;
    waiting: number[];
    completed: Record<number, [number, Exit]>;
    last_pid: number;
}

export interface Provider {
    name: string;
    version: string;
    provider: string;
    access: Access;
    exclusive?: boolean;
    device?: string | undefined;
}

export interface Pulse {
    resident: number;
    heap?: number;
}

export interface Service {
    provider: Provider;
    owner: number;
}

export interface Services {
    registry: Record<string, Service>;
    leases: Record<number, Lease>;
    denied: [string, string][];
    last_id: number;
}

export interface Start {
    grants: Grants;
    caller: number;
    startedAt: number;
    cwd?: string;
    args: string[];
    window?: string | undefined;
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

export interface SystemEvent {
    sequence: number;
    pid: number;
    kind: EventKind;
    result?: Exit;
}

export interface SystemState {
    sequence: number;
    processes: Process[];
    interfaces: InterfaceState[];
    devices: Device[];
    mounts: MountRecord[];
}

export interface Target {
    prefix: string;
    path: string;
    generated: boolean;
}

export interface Task {
    info: Details;
    grants: Grants;
    caller: number;
    outcome: Exit | undefined;
}

export interface TerminalConstants {
    escapeCode: string;
    csi: string;
    rubout: string;
    backspaceKey: string;
    cursorKeys: CursorKeys;
}

export interface VirtualFile {
    path: string;
    bytes: number[];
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

export type Access = "open" | "system" | "declared" | "ask";

export type Answer = { bytes: Uint8Array } | { info: FileInfo | undefined } | { entries: DirectoryEntry[] } | { paths: string[] } | { revision: number } | { status: FsStatus } | { indexed: boolean } | { changes: Change[] };

export type Backend = "memory" | "http" | "opfs" | "indexeddb";

export type Call = "status" | { stat: { path: string } } | { read: { path: string } } | { list: { path: string } } | { write: { path: string; bytes: Uint8Array } } | "workspace" | "clock" | { spawn: { path: string; args: string[]; cwd: string; env: Record<string, string> } } | { wait: { pid: number } } | { kill: { pid: number } } | { chdir: { path: string } };

export type Change = { type: "write"; path: string; value: Uint8Array } | { type: "mkdir"; path: string } | { type: "remove"; path: string };

export type CoreEffect = { path: { value: string } } | { flag: { value: boolean } } | { compared: { value: number } } | { canonicalized: { value: string } } | { terminalConstants: { value: TerminalConstants } } | { logRecord: { level: string; message: string } } | { lines: { value: string[] } } | { size: { value: number } } | { failed: { error: string } } | { watch: { effect: WatchEffect } };

export type CoreMessage = { normalize: { input: string; cwd?: string } } | { isFilePath: { path: string } } | { expandHome: { path: string; home: string } } | { parentOf: { path: string } } | { nameOf: { path: string } } | { isWithin: { path: string; root: string } } | { comparePaths: { left: string; right: string } } | { compareNames: { left: string; right: string } } | { canonicalize: { value: string } } | "terminal" | { controlKey: { letter: string } } | { isDigits: { value: string } } | { contentType: { path: string } } | { formatLog: { level: string; fields: string[] } } | { bufferWrite: { level: string; message: string } } | "bufferLines" | { checkFingerprint: { actualHash: string; expectedHash: string; actualSize: number; expectedSize: number } } | { checkLimit: { current: number; chunk: number; maximum: number } } | { watch: { command: WatchCommand } };

export type Edit = Change | Operation;

export type Effect = "available" | { spawned: { details: Details } } | { processes: { items: Process[] } } | { ready: { changed: boolean } } | { timedOut: { timedOut: boolean } } | { watchPolicy: { policy: WatchPolicy } } | { event: { event: SystemEvent } } | { sequence: { value: number } } | "killed" | { stopped: { outcome: Exit; children: number[] | undefined } } | { waited: { outcome: Exit | undefined } } | { completed: { retain: boolean } } | "forgotten" | "timers" | "measured" | { cwd: { path: string } } | { located: { path: string } } | "changedDirectory" | "registered" | "unregistered" | { generated: { paths: string[] } } | { mounted: { path: string } } | { visible: { visible: boolean } } | { resolved: { target: Target } } | "provided" | { revoked: { names: string[]; handles: number[] } } | { reserved: { id: number; reason: string; ask: boolean } } | "denied" | "confirmed" | "activated" | { valid: { valid: boolean } } | "closed" | { info: { info: FileInfo | undefined } } | { entries: { entries: DirectoryEntry[] } } | { virtualFiles: { files: VirtualFile[]; directories: string[] } } | { snapshot: { state: SystemState } } | { resolvedEdits: { prefix: string; edits: Edit[] } };

export type EventKind = "starting" | "running" | "stopping" | "exited" | "caps" | "cwd" | "mounts" | "interfaces" | "log";

export type Fault = "hung" | "memory" | "crash";

export type FilesEffect = { reply: { request: number; answer: Answer } } | { rejected: { request: number; error: string } } | { fetch: { path: string } } | { persist: { request: number; expected: number; revision: number; changes: Change[] } } | { transactionBegun: { id: number } } | { transactionValue: { id: number; value: Uint8Array | undefined } } | { transactionChanged: { id: number } } | { transactionEdits: { id: number; revision: number; edits: Edit[] } } | { transactionDropped: { id: number } };

export type FilesMessage = { read: { request: number; path: string; revision?: number } } | { stat: { request: number; path: string } } | { list: { request: number; path: string } } | { paths: { request: number; revision?: number } } | { status: { request: number } } | { changes: { request: number } } | { indexed: { request: number; path: string } } | { reset: { request: number; expected: Change[]; ignored: string } } | { commit: { request: number; expected: number; edits: Edit[] } } | { filled: { path: string; bytes: Uint8Array } } | { unavailable: { path: string; error: string } } | { persisted: { request: number } } | { unsaved: { request: number; error: string } } | { beginTransaction: { id: number; revision: number; entries: [string, Uint8Array][] } } | { readTransaction: { id: number; path: string } } | { writeTransaction: { id: number; path: string; value: Uint8Array } } | { removeTransaction: { id: number; path: string } } | { takeTransaction: { id: number } } | { dropTransaction: { id: number } };

export type Kind = "directory" | "file";

export type Message = "available" | { spawn: { executable: Executable; start: Start; now: number } } | "ps" | { ready: { pid: number } } | { timeout: { pid: number } } | { watchPolicy: { source: string; name: string } } | { event: { kind: EventKind; pid: number; result?: Exit } } | "sequence" | { kill: { caller: number; pid: number } } | { stop: { pid: number; reason: Reason; code?: number } } | { wait: { caller: number; pid: number } } | { complete: { pid: number } } | { forget: { pid: number } } | { timers: { pid: number; count: number } } | { measure: { pid: number; bytes: number } } | { cwd: { pid: number } } | { locate: { pid: number; path: string } } | { chdir: { pid: number; path: string; info: FileInfo | undefined } } | { register: { name: string } } | { unregister: { name: string } } | "generated" | { mount: { path: string } } | { visible: { pid: number; path: string } } | { resolve: { pid: number; path: string; write: boolean } } | { provide: { provider: Provider; owner: number } } | { withdraw: { name: string } } | { release: { pid: number } } | { reserve: { pid: number; name: string; reason: string; focused: boolean; activated: boolean } } | { deny: { id: number } } | { confirm: { id: number; allowed: boolean; focused: boolean } } | { activate: { id: number } } | { valid: { id: number } } | { close: { id: number } } | { stat: { path: string; info: FileInfo | undefined } } | { list: { path: string; entries: DirectoryEntry[] } } | { virtualFiles: { logs: string[]; boot: string[] } } | { snapshot: { rootBackend: string; rootReadOnly: boolean; custom: CustomMount[] } } | { resolveEdits: { pid: number; edits: Edit[] } };

export type Operation = { type: "rename"; path: string; to: string } | { type: "restore"; path: string };

export type Outcome = { replied: Reply } | { failed: string };

export type ProcessState = "starting" | "running" | "stopping";

export type ProgramKind = "command" | "window" | "session";

export type Reason = "exit" | "killed" | "crash" | "timeout" | "hung" | "memory" | "shutdown";

export type Reply = { status: FsStatus } | { info: FileInfo | undefined } | { bytes: Uint8Array } | { entries: DirectoryEntry[] } | { revision: number } | { workspace: Workspace } | { clock: { now: number; time: string } } | { spawned: { pid: number } } | { exited: { code: number } } | { cwd: string } | "done";

export type Status = "Asking" | "Opening" | "Active";

export type WatchCommand = { start: { id: number; policy: WatchPolicy } } | { timer: { id: number; token: number } } | { pong: { id: number; token: number; pulse: Pulse } } | { crash: { id: number; token: number } } | { stop: { id: number } };

export type WatchEffect = { ping: { id: number; token: number } } | { schedule: { id: number; token: number; delay: number } } | { cancel: { id: number; token: number } } | { failed: { id: number; reason: Fault } } | { stopped: { id: number } } | { rejected: { id: number; error: string } };

export class FilesInstance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: State);
    static restore(state: State): FilesInstance;
    save(): State;
    step(message: FilesMessage): FilesEffect[];
}

export class Instance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: Config);
    static restore(state: MachineState): Instance;
    save(): MachineState;
    step(message: Message): Effect[];
}

export declare function createFiles(config: ConstructorParameters<typeof FilesInstance>[0]): FilesInstance;
export declare function restoreFiles(state: Parameters<typeof FilesInstance.restore>[0]): FilesInstance;

export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
