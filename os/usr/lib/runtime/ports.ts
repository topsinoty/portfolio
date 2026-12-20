import type {
  SystemEvent,
  SystemState,
  ExitResult,
} from "../../../../packages/kernel/src/index.ts";
import type { FileMethods, FsStatus, StoredChange } from "../../../../packages/fs/src/index.ts";
import type { HostMethods } from "./executable.ts";
import type { Plan } from "./types.ts";

export type Frame = Readonly<{ state: SystemState; storage: FsStatus }>;

export interface Platform extends HostMethods {
  driver(name: string, pid: number): MessagePort;
  output(text: string): void;
  invoke: Endpoint["invoke"];
  changed(event: SystemEvent, frame: Frame): void;
  failed(message: string): void;
  report(message: string): void;
}

export interface Control {
  boot(plan: Plan, status: FsStatus): Promise<void>;
  log(lines: ReadonlyArray<string>): void;
  snapshot(): Frame;
  run(name: string, parameters: ReadonlyArray<string>): Promise<ExitResult>;
  spawn(name: string, parameters: ReadonlyArray<string>): Promise<number>;
  kill(pid: number): Promise<ExitResult>;
  files(): MessagePort;
  shutdown(): Promise<void>;
}

export interface Endpoint {
  invoke(service: string, method: string, parameters: unknown, pid: number): unknown;
}

export interface Session {
  driver(): Promise<MessagePort>;
  commands(): Plan["commands"];
}

export type FileClient = FileMethods & Readonly<{ changes(): ReadonlyArray<StoredChange> }>;

export interface FileClients {
  connect(port: MessagePort): void;
}

export interface FilesystemSession extends Session {
  changed(status: FsStatus): void;
}
export interface WindowSession extends Session {
  setWindow(pid: number, id: number): void;
  inspect(pid: number): Promise<unknown>;
}

export interface WindowEvents {
  exited(pid: number): void;
  restore(pids: ReadonlyArray<number>): void;
}

export interface TerminalDriver {
  open(pid: number, port: MessagePort): Promise<void>;
}

export interface WindowDriver {
  open(pid: number, parameters: ReadonlyArray<string>): Promise<void>;
}
