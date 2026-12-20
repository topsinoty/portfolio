import type { FileSystem } from '../../fs/src/index.ts';
export type Cancel = () => void;
export type StopReason = 'exit' | 'killed' | 'timeout' | 'crash' | 'shutdown';
export type Access = 'open' | 'declared' | 'ask' | 'system';
export interface ExitResult {
  readonly pid: number;
  readonly code: number;
  readonly reason: StopReason;
}
export interface Ticket {
  readonly pid: number;
  readonly ready: Promise<boolean>;
}
export interface Process {
  readonly pid: number;
  readonly parentPid: number;
  readonly name: string;
  readonly package: string;
  readonly version: string;
  readonly startedAt: number;
  readonly state: 'starting' | 'running' | 'stopping' | 'exited';
  readonly args: readonly string[];
  readonly handles: readonly string[];
  readonly timers: number;
  readonly window?: string;
  readonly declaredMemory?: string;
  readonly measuredBytes?: number;
}
export interface Mount {
  readonly path: string;
  readonly source: string;
  readonly writable: boolean;
  readonly exportable: boolean;
}
export interface InterfaceState {
  readonly name: string;
  readonly provider: string;
  readonly version: string;
  readonly access: Access;
  readonly pids: readonly number[];
}
export interface Device {
  readonly name: string;
  readonly pids: readonly number[];
}
export interface SystemState {
  readonly sequence: number;
  readonly processes: readonly Process[];
  readonly interfaces: readonly InterfaceState[];
  readonly devices: readonly Device[];
  readonly mounts: readonly Mount[];
}
export interface SystemEvent {
  readonly sequence: number;
  readonly pid: number;
  readonly kind:
    'starting' | 'running' | 'stopping' | 'exited' | 'caps' | 'mounts' | 'interfaces' | 'log';
  readonly result?: ExitResult;
}
export interface Handle {
  call(method: string, parameters?: unknown): Promise<unknown>;
  on(event: string, listener: (value: unknown) => void): Cancel;
  close(): void;
}
export interface Client {
  readonly pid: number;
  readonly name: string;
  readonly package: string;
  readonly signal: AbortSignal;
}
export interface Provider {
  readonly name: string;
  readonly access: Access;
  readonly version: string;
  readonly provider: string;
  readonly exclusive?: boolean;
  readonly device?: string;
  open(client: Client): Handle | Promise<Handle>;
}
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
export interface Streams {
  readonly stdin: Input;
  readonly stdout: Output;
  readonly stderr: Output;
}
export interface SpawnOptions extends Partial<Streams> {
  readonly cwd?: string;
  readonly env?: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal;
}
export interface Sys {
  spawn(name: string, arguments_: readonly string[], options?: SpawnOptions): Ticket;
  wait(pid: number): Promise<ExitResult>;
  kill(pid: number): Promise<ExitResult>;
  chdir(path: string): Promise<void>;
}
export interface ProgramContext extends Streams {
  readonly pid: number;
  readonly parentPid: number;
  readonly args: readonly string[];
  readonly cwd: string;
  readonly env: Record<string, string>;
  readonly fs: FileSystem;
  readonly signal: AbortSignal;
  readonly sys: Sys;
  ready(): void;
  exit(code: number): void;
  request(name: string, reason?: string): Promise<Handle>;
  setTimer(function_: Cancel, ms: number): Cancel;
}
export interface Program {
  start(context: ProgramContext): void | Promise<void>;
  stop(reason: StopReason): void | Promise<void>;
}
export interface Registration {
  readonly name: string;
  readonly package: string;
  readonly version: string;
  readonly kind: 'command' | 'window' | 'session';
  readonly system?: boolean;
  readonly canSpawn?: boolean;
  readonly canChdir?: boolean;
  readonly canManage?: boolean;
  readonly read?: readonly string[];
  readonly write?: readonly string[];
  readonly uses?: readonly string[];
  readonly memory?: string;
  publicArgs?(arguments_: readonly string[]): readonly string[];
  create(): Program;
}
export interface KernelOptions {
  readonly programs?: readonly Registration[];
  readonly providers?: readonly Provider[];
  readonly permission?: Permission;
  readonly fs?: FileSystem;
  readonly clock?: () => number;
  readonly readyMs?: number;
  readonly stopMs?: number;
  readonly retainMs?: number;
  readonly flush?: () => Promise<void>;
}
export interface Kernel {
  spawn(name: string, arguments_?: readonly string[], options?: SpawnOptions): Ticket;
  kill(pid: number): Promise<ExitResult>;
  wait(pid: number): Promise<ExitResult>;
  ps(): readonly Process[];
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
