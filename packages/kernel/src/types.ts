import type { Pulse, WatchPolicy, Fault, Logger, Files, LogBuffer } from "../../core/src/index.ts";

import type { FileSystem, FsStatus } from "../../fs/src/index.ts";

import type { systemCalls } from "./channel.ts";

export type Cancel = () => void;
export type StopReason = "exit" | "killed" | "timeout" | Fault | "shutdown";
export type Access = "open" | "declared" | "ask" | "system";
export type ExitResult = Readonly<{
  pid: number;
  code: number;
  reason: StopReason;
}>;
export type Ticket = Readonly<{
  pid: number;
  ready: Promise<boolean>;
}>;
type ProcessState = "starting" | "running" | "stopping" | "exited";
type EventKind = ProcessState | "caps" | "cwd" | "mounts" | "interfaces" | "log";
export type Process = Pick<Registration, "name" | "package" | "version"> &
  Readonly<{
    pid: number;
    parentPid: number;
    startedAt: number;
    state: ProcessState;
    args: ReadonlyArray<string>;
    cwd: string;
    handles: ReadonlyArray<string>;
    timers: number;
    window?: string;
    declaredMemory?: string;
    measuredBytes?: number;
  }>;
export type Mount = Readonly<{
  path: string;
  source: string;
  writable: boolean;
  exportable: boolean;
}>;
export type InterfaceState = Pick<Device, "pids"> & Omit<Provider, "open" | "device" | "exclusive">;
export type Device = Readonly<{
  name: string;
  pids: ReadonlyArray<number>;
}>;
export type SystemState = Readonly<{
  sequence: number;
  processes: ReadonlyArray<Process>;
  interfaces: ReadonlyArray<InterfaceState>;
  devices: ReadonlyArray<Device>;
  mounts: ReadonlyArray<Mount>;
}>;
export type SystemEvent = Readonly<{
  sequence: number;
  pid: number;
  kind: EventKind;
  result?: ExitResult;
}>;
export interface Handle {
  call(method: string, parameters?: unknown): Promise<unknown>;
  on(event: string, listener: (value: unknown) => void): Cancel;
  close(): void;
}
export type Client = Pick<Process, "pid" | "name" | "package"> & Pick<ProgramContext, "signal">;
export type Provider = Readonly<{
  name: string;
  access: Access;
  version: string;
  provider: string;
  exclusive?: boolean;
  device?: string;
  open(client: Client): Handle | Promise<Handle>;
}>;
export interface Permission {
  focused(pid: number): boolean;
  activated(pid: number): boolean;
  confirm(client: Client, provider: Provider, reason: string): Promise<boolean>;
}
export interface Output {
  write(text: string): void;
}
export interface Input {
  onData(consume: (text: string) => void): Cancel;
  onResize(listener: (columns: number, rows: number) => void): Cancel;
  onInterrupt(listener: Cancel): Cancel;
}
export type Streams = Readonly<{
  stdin: Input;
  stdout: Output;
  stderr: Output;
}>;
export type SpawnOptions = Partial<Streams> &
  Readonly<{
    cwd?: string;
    env?: Readonly<Record<string, string>>;
    signal?: AbortSignal;
    window?: string;
  }>;
export interface Sys extends Pick<Kernel, "wait" | "kill"> {
  spawn(...parameters: Parameters<Kernel["spawn"]>): Promise<Ticket>;
  chdir(path: string): Promise<void>;
}
export type ProcessInfo = Pick<Process, "pid" | "parentPid" | "args"> &
  Readonly<{
    cwd: string;
    env: Record<string, string>;
  }>;
export type ProgramContext = Streams &
  ProcessInfo &
  Readonly<{
    fs: FileSystem;
    signal: AbortSignal;
    sys: Sys;
    ready(): void;
    exit(code: number): void;
    request(name: string, reason?: string): Promise<Handle>;
    setTimer(callback: Cancel, ms: number): Cancel;
  }>;
export interface Program {
  start(context: ProgramContext): void | Promise<void>;
  stop(reason: StopReason): void | Promise<void>;
  terminate?(): void;
}
export type Grants = Readonly<{
  canSpawn?: boolean;
  canChdir?: boolean;
  canManage?: boolean;
  read?: ReadonlyArray<string>;
  write?: ReadonlyArray<string>;
  uses?: ReadonlyArray<string>;
}>;
export type Registration = Grants &
  Readonly<{
    name: string;
    package: string;
    version: string;
    kind: "command" | "window" | "session";
    system?: boolean;
    memory?: string;
    publicArgs?(parameters: ReadonlyArray<string>): ReadonlyArray<string>;
    streams?(pid: number, signal: AbortSignal): Streams;
    create?(): Program;
  }>;
export type Schedule = (run: Cancel, delay: number) => Cancel;

export type ProcessPolicy = Readonly<{
  home: string;
  readyMs: number;
  stopMs: number;
  schedule: Schedule;
  clock: () => number;
}>;

export type KernelPorts = ProcessPolicy &
  Readonly<{
    logs: LogBuffer;
    programs: ReadonlyArray<Registration>;
    providers: ReadonlyArray<Provider>;
    permission?: Permission;
    fs: FileSystem;
    bootLog: ReadonlyArray<string>;
    version: string;
    virtual: (files: Files, directories: ReadonlyArray<string>) => FileSystem;
    retainMs: number;
    flush?: () => Promise<void>;
    host: ProgramHost;
  }>;
export type KernelOptions = Partial<KernelPorts>;

export interface Kernel {
  spawn(name: string, parameters: ReadonlyArray<string>, options?: SpawnOptions): Ticket;
  kill(pid: number): Promise<ExitResult>;
  wait(pid: number): Promise<ExitResult>;
  ps(): ReadonlyArray<Process>;
  mount(path: string, adapter: FileSystem): void;
  snapshot(): SystemState;
  subscribe(listener: (event: SystemEvent) => void): Cancel;
  register(program: Registration): Cancel;
  provide(provider: Provider, ownerPid?: number): Cancel;
  setWindow(pid: number, id?: string): void;
  measure(pid: number, bytes: number): void;
  log(text: string): void;
  shutdown(): Promise<void>;
}

export interface Events {
  event(id: number, value: unknown): void;
}

export interface Calls {
  call: Handle["call"];
  listen(id: number, event: string): void;
  cancel(id: number): void;
}

export type Initial = ProcessInfo &
  Readonly<{
    status: FsStatus;
  }>;

export interface ProcessMethods {
  start(initial: Initial): Promise<void>;
  stop(reason: StopReason): Promise<void>;
  data(text: string): void;
  resize(columns: number, rows: number): void;
  interrupt(): void;
  timer(id: number): void;
  revision(status: FsStatus): void;
}

export type SystemCalls = ReturnType<typeof systemCalls>;

export interface ProgramHost {
  create(registration: Registration, fail: (reason: Fault) => void): Program;
}

export type Failure = Parameters<ProgramHost["create"]>[1];

export type Launch = Pick<ProgramContext, "pid" | "signal"> &
  Readonly<{
    registration: Registration;
    port: MessagePort;
    fail: Failure;
  }>;

export type MountPorts = Pick<KernelPorts, "fs" | "logs" | "home"> &
  Pick<KernelPorts, "bootLog" | "virtual">;

export type Owner = Client &
  Readonly<{
    program: Registration;
    handles: Map<Handle, string>;
  }>;

export type Service = Readonly<{
  provider: Provider;
  handles: Map<Handle, number>;
  ownerPid?: number;
}> & { isOpening: boolean };

export type Runtime = Readonly<{
  owner: Owner;
  ready: Promise<boolean>;
  result: Promise<ExitResult>;
  parentPid: number;
  children: Set<number>;
  info(): Process;
  start(): void;
  stop(reason: StopReason, code: number): Promise<ExitResult>;
  setWindow(id?: string): void;
  measure(bytes: number): void;
}>;

export type Services = Readonly<{
  logger: Logger;
  options: ProcessPolicy;
  host: ProgramHost;
  sys: Omit<Sys, "chdir">;
  scope(program: Registration, signal: AbortSignal): FileSystem;
  notify(kind: SystemEvent["kind"], pid: number): void;
  request(owner: Owner, name: string, reason?: string): Promise<Handle>;
  release(owner: Owner): void;
  exited(result: ExitResult): void;
}>;

export type ProcessStart = Pick<ProgramContext, "pid" | "parentPid" | "args"> &
  Readonly<{
    registration: Registration;
    options: SpawnOptions;
  }>;

export interface ProcessHost {
  get(pid: number): Runtime;
  spawn(
    name: string,
    parameters: ReadonlyArray<string>,
    input: SpawnOptions,
    caller: number,
  ): Ticket;
  wait(pid: number): Promise<ExitResult>;
  kill(pid: number): Promise<ExitResult>;
}

export interface ProcessTable {
  get(pid: number): Runtime;
  exited(result: ExitResult): void;
}

export type Action = (method: string, parameters: unknown, client: Client) => unknown;

export interface HostDriver {
  start(process: Launch): Promise<void>;
  release(pid: number): void;
  ping(): Promise<Pulse>;
  terminate(): void;
}

export type Placement = WatchPolicy &
  Readonly<{
    key: string;
    shared: boolean;
  }>;

export type HostPorts = Readonly<{
  place(process: Launch): Placement;
  open(key: string): HostDriver;
  schedule: Schedule;
  fault(key: string, reason: Fault): void;
}>;
