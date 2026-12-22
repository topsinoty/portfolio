import type { PrecompiledModuleSource } from "ses";
import type { Fingerprint, Pulse } from "~/usr/lib/runtime/core";

export type ModuleFile = Fingerprint &
  Readonly<{
    label: string;
    imports: ReadonlyArray<string>;
  }>;

export type Executable = Readonly<{
  entry: string;
  grants?: ReadonlyArray<string>;
  target?: string;
}>;

export type Archive = Readonly<{
  modules: ReadonlyArray<ModuleFile>;
  paths: Readonly<Record<string, Executable>>;
  adapters: Readonly<Record<string, string>>;
  services: Readonly<Record<string, string>>;
}>;

export type LoadedModule = Readonly<{
  source: PrecompiledModuleSource;
  size: number;
}>;

export type Image = Executable &
  Readonly<{
    modules: ReadonlyMap<string, LoadedModule>;
  }>;

export interface Host {
  start(pid: number, image: Image, process: MessagePort, services: MessagePort): void;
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
