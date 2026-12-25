import type { Pulse } from "~/lib/runtime/core";
import type { Installed } from "~/lib/runtime/installed";

export type ModuleFile = Readonly<{ label: string; size: number; imports: ReadonlyArray<string> }>;

export const appHost = "/lib/runtime/app.ts";

export function moduleUrl(label: string) {
  return `/_modules${label}.js`;
}

export type Executable = Readonly<{ entry: string; target?: string }>;

export type Archive = Readonly<{
  modules: ReadonlyArray<ModuleFile>;
  paths: Readonly<Record<string, Executable>>;
  services: Readonly<Record<string, string>>;
  installed: Readonly<Record<string, Installed>>;
}>;

export type Image = Executable & Readonly<{ size: number }>;

export interface Host {
  start(pid: number, image: Image, process: MessagePort, services: MessagePort): Promise<void>;
  release(pid: number): void;
  ping(): Pulse;
}

export type Start = (process: MessagePort, services: MessagePort, target: unknown) => void;

export interface HostMethods {
  open(key: string): void;
  launch(
    key: string,
    pid: number,
    path: string,
    process: MessagePort,
    services: MessagePort,
  ): Promise<void>;
  ping(key: string): Promise<Pulse>;
  release(key: string, pid: number): void;
  terminate(key: string): void;
}
