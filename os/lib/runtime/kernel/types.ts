import type { os as Native } from "@modules/os@1";
import type { app } from "@modules/app@1";
import type { KernelMachine } from "~/lib/runtime/kernel/client";
import type { Pulse, WatchPolicy, Fault, Files } from "~/lib/runtime/core";

import type { FileSystem, FsStatus } from "~/lib/runtime/filesystem";

import type { systemCalls } from "~/lib/runtime/kernel/channel";

export type Cancel = () => void;
export type StopReason = Native.Reason;
export type EventKind = Native.EventKind;
export type Access = Native.Access;
export type ExitResult = Readonly<Native.Exit>;
export type Ticket = Readonly<{ pid: number; ready: Promise<boolean> }>;
export type Process = Readonly<ReturnType<KernelMachine["ps"]>[number]>;
export type InterfaceState = Readonly<Omit<Native.InterfaceState, "device">>;
export type Device = Readonly<Native.Device>;
export type SystemState = Readonly<ReturnType<KernelMachine["snapshot"]>>;
export type SystemEvent = Readonly<Native.SystemEvent>;
export interface Handle {
  call(method: string, parameters?: unknown): Promise<unknown>;
  on(event: string, listener: (value: unknown) => void): Cancel;
  close(): void;
}
export type Client = Pick<Process, "pid" | "name" | "package"> & Pick<ProgramContext, "signal">;
export type Provider = Readonly<
  Omit<Native.Provider, "exclusive"> & {
    exclusive?: boolean;
    open(client: Client): Handle | Promise<Handle>;
  }
>;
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
export type Streams = Readonly<{ stdin: Input; stdout: Output; stderr: Output }>;
export type Delivery = Extract<app.Message, { tag: "input" | "child" }>;
export type Serving = Readonly<{ call: app.ServiceCall; reply(answer: app.Answer): void }>;
export type SpawnOptions = Partial<Streams> &
  Readonly<{
    cwd?: string;
    env?: Readonly<Record<string, string>>;
    signal?: AbortSignal;
    window?: string;
    stdio?: Native.Stdio;
    serve?: Serving;
  }>;
export interface Sys extends Pick<Kernel, "wait" | "kill"> {
  spawn(...parameters: Parameters<Kernel["spawn"]>): Promise<Ticket>;
  chdir(path: string): Promise<void>;
  write(pid: number, data: string): Promise<void>;
}
export type ProcessInfo = Pick<Process, "pid" | "parentPid" | "args"> &
  Readonly<{ cwd: string; env: Record<string, string> }>;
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
    onMessage(listener: (message: Delivery) => void): Cancel;
    serve?: app.ServiceCall;
    reply(answer: app.Answer): void;
  }>;
export interface Program {
  start(context: ProgramContext): void | Promise<void>;
  stop(reason: StopReason): void | Promise<void>;
  terminate?(): void;
}
export type Grants = Readonly<Partial<Omit<Native.Grants, "system">>>;
export type Registration = Readonly<
  Native.Executable &
    Partial<Native.Grants> & {
      publicArgs?(parameters: ReadonlyArray<string>): ReadonlyArray<string>;
      streams?(pid: number, signal: AbortSignal): Streams | undefined;
      create?(): Program;
    }
>;
export type Journal = (line: string) => void;

export type Schedule = (run: Cancel, delay: number) => Cancel;

export type ProcessPolicy = Readonly<{
  layout: Native.LayoutConfig;
  readyMs: number;
  stopMs: number;
  schedule: Schedule;
  clock: () => number;
}>;

export type KernelPorts = ProcessPolicy &
  Readonly<{
    programs: ReadonlyArray<Registration>;
    providers: ReadonlyArray<Provider>;
    permission?: Permission;
    fs: FileSystem;
    version: string;
    virtual: (files: Files, directories: ReadonlyArray<string>) => FileSystem;
    retainMs: number;
    flush?: () => Promise<void>;
    journaled?: (line: string) => void;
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
  measure(pid: number, bytes: number): void;
  log(text: string): void;
  deliver(pid: number, message: Delivery): void;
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

export type Initial = ProcessInfo & Readonly<{ status: FsStatus; serve?: app.ServiceCall }>;

export interface ProcessMethods {
  start(initial: Initial): Promise<void>;
  stop(reason: StopReason): Promise<void>;
  data(text: string): void;
  resize(columns: number, rows: number): void;
  interrupt(): void;
  timer(id: number): void;
  revision(status: FsStatus): void;
  message(message: Delivery): void;
}

export type SystemCalls = ReturnType<typeof systemCalls>;

export interface ProgramHost {
  create(registration: Registration, fail: (reason: Fault) => void): Program;
}

export type Failure = Parameters<ProgramHost["create"]>[1];

export type Launch = Pick<ProgramContext, "pid" | "signal"> &
  Readonly<{ registration: Registration; port: MessagePort; fail: Failure }>;

export type MountPorts = Pick<KernelPorts, "fs"> & Pick<KernelPorts, "virtual">;

export type Runtime = Readonly<{
  ready: Promise<boolean>;
  result: Promise<ExitResult>;
  start(): void;
  stop(reason: StopReason, code?: number): Promise<ExitResult>;
  deliver(message: Delivery): void;
}>;

export type Services = Readonly<{
  machine: KernelMachine;
  options: ProcessPolicy;
  host: ProgramHost;
  sys: Omit<Sys, "chdir">;
  scope(pid: number, signal: AbortSignal): FileSystem;
  request(owner: Client, name: string, reason?: string): Promise<Handle>;
  release(pid: number): void;
  stopChildren(children: ReadonlyArray<number>): void;
  exited(result: ExitResult): void;
}>;

export type ProcessStart = Pick<ProgramContext, "pid" | "parentPid" | "args"> &
  Readonly<{ registration: Registration; options: SpawnOptions }>;

export type Action = (method: string, parameters: unknown, client: Client) => unknown;

export interface HostDriver {
  start(process: Launch): Promise<void>;
  release(pid: number): void;
  ping(): Promise<Pulse>;
  terminate(): void;
}

export type Placement = WatchPolicy & Readonly<{ key: string }>;

export type HostPorts = Readonly<{
  place(process: Launch): Placement;
  open(key: string): HostDriver;
  schedule: Schedule;
  fault(key: string, reason: Fault): void;
}>;
