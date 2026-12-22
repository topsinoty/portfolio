import type { Desk, Message } from "@packages/wm";
import type { Match, Position } from "@packages/picker";
import type { SystemEvent, SystemState, ExitResult } from "~/usr/lib/runtime/kernel";
import type { FileMethods, FsStatus, StoredChange } from "~/usr/lib/runtime/filesystem";
import type { HostMethods } from "~/usr/lib/runtime/executable";
import type { Plan } from "~/usr/lib/runtime/types";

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
  files(): MessagePort;
  commands(): Plan["commands"];
  shutdown(): Promise<void>;
}

export interface Endpoint {
  invoke(service: string, method: string, parameters: unknown, pid: number): unknown;
}

export interface Session {
  driver(): Promise<MessagePort>;
  commands(): Plan["commands"];
}

export type FileClient = FileMethods &
  Readonly<{
    changes(): Readonly<{ revision: number; changes: ReadonlyArray<StoredChange> }>;
    reset(expected: ReadonlyArray<StoredChange>, ignored: string): Promise<number>;
  }>;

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

export interface WindowServer {
  step(message: Message): void;
  open(program: string, parameters: ReadonlyArray<string>): Promise<number>;
  exec(program: string, parameters: ReadonlyArray<string>): Promise<void>;
  key(key: string): Promise<Desk>;
}

export type PickRequest = Readonly<{ title: string; lines: number; position: Position }>;

export interface PickerView {
  open(request: PickRequest): Promise<ReadonlyArray<string>>;
}

export interface PickerDriver {
  filter(query: string, limit: number): ReadonlyArray<Match>;
}

export interface WindowEvents {
  exited(pid: number): void;
  moved(pid: number): void;
}

export interface TerminalDriver {
  open(pid: number, port: MessagePort): Promise<void>;
}

export interface WindowDriver {
  open(pid: number, parameters: ReadonlyArray<string>): Promise<void>;
}
