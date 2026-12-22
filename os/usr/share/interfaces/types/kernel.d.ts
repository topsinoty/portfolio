import type { DirectoryEntry, FileInfo, Edit } from "./core";
export type { DirectoryEntry, FileInfo, Edit };

export interface Config {
    home: string;
    version: string;
    now: number;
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

export interface Grants {
    system?: boolean;
    canSpawn?: boolean;
    canManage?: boolean;
    canChdir?: boolean;
    read?: readonly string[];
    write?: readonly string[];
    uses?: readonly string[];
}

export interface HostPolicy {
    interval: number;
    deadline: number;
    budget: number;
    pool?: string;
}

export interface InterfaceState {
    name: string;
    version: string;
    provider: string;
    access: Access;
    pids: number[];
    device?: string;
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
    exportable: boolean;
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

export interface VirtualFile {
    path: string;
    bytes: number[];
}

export type Access = "open" | "system" | "declared" | "ask";

export type Effect = "available" | { spawned: { details: Details } } | { processes: { items: Process[] } } | { ready: { changed: boolean } } | { timedOut: { timedOut: boolean } } | { hostPolicy: { policy: HostPolicy } } | { event: { event: SystemEvent } } | { sequence: { value: number } } | "killed" | { stopped: { outcome: Exit; children: number[] | undefined } } | { waited: { outcome: Exit | undefined } } | { completed: { retain: boolean } } | "forgotten" | "timers" | "window" | "measured" | { cwd: { path: string } } | { located: { path: string } } | "changedDirectory" | "registered" | "unregistered" | { generated: { paths: string[] } } | { mounted: { path: string } } | { visible: { visible: boolean } } | { resolved: { target: Target } } | "provided" | { revoked: { names: string[]; handles: number[] } } | { reserved: { id: number; reason: string; ask: boolean } } | "denied" | "confirmed" | "activated" | { valid: { valid: boolean } } | "closed" | { info: { info: FileInfo | undefined } } | { entries: { entries: DirectoryEntry[] } } | { virtualFiles: { files: VirtualFile[]; directories: string[] } } | { snapshot: { state: SystemState } } | { resolvedEdits: { prefix: string; edits: Edit[] } };

export type EventKind = "starting" | "running" | "stopping" | "exited" | "caps" | "cwd" | "mounts" | "interfaces" | "log";

export type HostKind = "kernel" | "program" | "command";

export type Message = "available" | { spawn: { executable: Executable; start: Start; now: number } } | "ps" | { ready: { pid: number } } | { timeout: { pid: number } } | { hostPolicy: { source: string; kind: HostKind; name: string } } | { event: { kind: EventKind; pid: number; result?: Exit } } | "sequence" | { kill: { caller: number; pid: number } } | { stop: { pid: number; reason: Reason; code?: number } } | { wait: { caller: number; pid: number } } | { complete: { pid: number } } | { forget: { pid: number } } | { timers: { pid: number; count: number } } | { window: { pid: number; id: string | undefined } } | { measure: { pid: number; bytes: number } } | { cwd: { pid: number } } | { locate: { pid: number; path: string } } | { chdir: { pid: number; path: string; info: FileInfo | undefined } } | { register: { name: string } } | { unregister: { name: string } } | "generated" | { mount: { path: string } } | { visible: { pid: number; path: string } } | { resolve: { pid: number; path: string; write: boolean } } | { provide: { provider: Provider; owner: number } } | { withdraw: { name: string } } | { release: { pid: number } } | { reserve: { pid: number; name: string; reason: string; focused: boolean; activated: boolean } } | { deny: { id: number } } | { confirm: { id: number; allowed: boolean; focused: boolean } } | { activate: { id: number } } | { valid: { id: number } } | { close: { id: number } } | { stat: { path: string; info: FileInfo | undefined } } | { list: { path: string; entries: DirectoryEntry[] } } | { virtualFiles: { logs: string[]; boot: string[] } } | { snapshot: { rootBackend: string; rootReadOnly: boolean; custom: CustomMount[] } } | { resolveEdits: { pid: number; edits: Edit[] } };

export type ProcessState = "starting" | "running" | "stopping";

export type ProgramKind = "command" | "window" | "session";

export type Reason = "exit" | "killed" | "crash" | "timeout" | "hung" | "memory" | "shutdown";

export type Status = "Asking" | "Opening" | "Active";

export class Instance {
    free(): void;
    [Symbol.dispose](): void;
    constructor(config: Config);
    static restore(state: MachineState): Instance;
    save(): MachineState;
    step(message: Message): Effect[];
}

export declare function create(config: ConstructorParameters<typeof Instance>[0]): Instance;
export declare function restore(state: Parameters<typeof Instance.restore>[0]): Instance;
