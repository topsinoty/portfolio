import type { Files, LogBuffer, Fault } from "../../core/src/index.ts";
import type { FileSystem } from "../../fs/src/index.ts";
import type { ProgramHost } from "./host.ts";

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
type EventKind = ProcessState | "caps" | "mounts" | "interfaces" | "log";
export type Process = Pick<Registration, "name" | "package" | "version"> &
  Readonly<{
    pid: number;
    parentPid: number;
    startedAt: number;
    state: ProcessState;
    args: ReadonlyArray<string>;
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
  cwd: string;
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
