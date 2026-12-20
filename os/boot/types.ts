import type * as z from "zod/mini";
import type {
  Workspace,
  FsAdapter,
  StoredChange,
  FileSystem,
} from "../../packages/fs/src/index.ts";
import type { Kernel, Schedule } from "../../packages/kernel/src/index.ts";
import type { CommandRegistry, CommandHost, ActionResult } from "../usr/lib/commands/index.ts";

import type { Desktop } from "../../packages/desktop/src/index.ts";
import type { manifestSchema, indexSchema } from "./schema.ts";

import type { BuildResult } from "../../packages/site-build/src/index.ts";

import type { Platform } from "../usr/lib/runtime/ports.ts";
import type {
  HostMethods,
  Image,
  ModuleFile,
  LoadedModule,
} from "../usr/lib/runtime/executable.ts";
import type { createHosts } from "./hosts.ts";
import type { Fingerprint } from "../../packages/core/src/index.ts";

export type Source = Readonly<{
  read(file: Fingerprint): Promise<Uint8Array>;
  report(file: ModuleFile, load: () => Promise<LoadedModule>): Promise<LoadedModule>;
}>;

export type Driver = Readonly<{
  load(path: string): Promise<Image>;
  open(name: string, port: MessagePort, failed: () => void): () => void;
}>;

export type Drivers = Omit<Platform, keyof HostMethods> &
  Parameters<typeof createHosts>[0] &
  Readonly<{
    schedule: Schedule;
  }>;

export type BuildRequest = Readonly<{
  profiles: "all" | ReadonlyArray<string>;
  base: string;
  files?: ReadonlyMap<string, Uint8Array>;
}>;

export type Built = Readonly<{
  revision: number;
  generation: number;
  result: BuildResult;
  finishedAt: number;
}>;

export interface Builder {
  run(request: BuildRequest): Promise<Built>;
  last(): Built | undefined;
}

export type BuilderOptions = Readonly<{
  fs: FileSystem;
  workerUrl: string;
  releaseId: string;
  sourceDateEpoch: number;
  origin: string;
}>;

export interface BootLog {
  step(label: string, run: () => Promise<Done>): Promise<void>;
  lines(): ReadonlyArray<string>;
}

export type Done = Readonly<{
  bytes?: number;
  detail?: string;
}>;

export type SessionParts = Readonly<{
  desktop: Desktop;
  changes: () => ReadonlyArray<StoredChange>;
  readBase: (path: string) => Promise<Uint8Array | undefined>;
  release: string;
  commit: string;
  baseFiles: () => Promise<ReadonlyMap<string, Uint8Array>>;
  manifest: ReadonlyArray<Readonly<{ path: string; sha256: string }>>;
  builder: Builder;
  fs: FileSystem;
  apps: () => ReadonlyArray<Readonly<{ name: string; description: string }>>;
  launch: (name: string) => Promise<ActionResult>;
}>;

export type Handler = (
  parts: SessionParts,
  parameters: ReadonlyArray<string>,
) => Promise<ActionResult>;

export type BootSettings = Readonly<{
  release: string;
  status: HTMLElement;
  button: HTMLButtonElement;
}>;

export type Manifest = z.infer<typeof manifestSchema>;

export type Index = z.infer<typeof indexSchema>;

export interface Running {
  readonly undo: Array<() => Promise<void> | void>;
  manifest?: Manifest;
  index?: Index;
  workspace?: Workspace;
  fs?: FsAdapter;
  kernel?: Kernel;
  registry?: CommandRegistry;
  builder?: Builder;
  desktop?: Desktop;
  host?: CommandHost;
  readBase?: (path: string) => Promise<Uint8Array | undefined>;
}
