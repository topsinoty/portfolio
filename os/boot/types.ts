import type * as z from "zod/mini";
import type { StoredChange, FileSystem } from "~/usr/lib/runtime/filesystem";
import type { Schedule } from "~/usr/lib/runtime/kernel";
import type { ActionResult } from "~/usr/lib/commands";
import type { browserHost } from "~/boot/session";
import type { browserVolume } from "~/boot/storage";
import type { startMachine } from "~/boot/browser";

import type { Desktop } from "~/boot/desktop/types";
import type { manifestSchema, indexSchema } from "~/boot/schema";

import type { BuildResponse } from "@packages/site-build";

import type { Platform } from "~/usr/lib/runtime/ports";
import type { HostMethods, Image, ModuleFile, LoadedModule } from "~/usr/lib/runtime/executable";
import type { createHosts } from "~/boot/hosts";
import type { Fingerprint } from "~/usr/lib/runtime/core";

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
  result: BuildResponse;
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
  artifact: Source["report"];
  lines(): ReadonlyArray<string>;
}

export type Done = Readonly<{
  bytes?: number;
  detail?: string;
}>;

export type SessionParts = Readonly<{
  desktop: Desktop;
  changes: () => Promise<Readonly<{ revision: number; changes: ReadonlyArray<StoredChange> }>>;
  reset: (expected: ReadonlyArray<StoredChange>, ignored: string) => Promise<number>;
  readBase: (path: string) => Promise<Uint8Array | undefined>;
  release: string;
  commit: string;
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
  left(): void;
}>;

export type Manifest = z.infer<typeof manifestSchema>;

export type Index = z.infer<typeof indexSchema>;

export interface Running {
  readonly undo: Array<() => Promise<void> | void>;
  manifest?: Manifest;
  index?: Index;
  volume?: ReturnType<typeof browserVolume>;
  machine?: Awaited<ReturnType<typeof startMachine>>;
  builder?: Builder;
  desktop?: Desktop;
  host?: ReturnType<typeof browserHost>;
  readBase?: (path: string) => Promise<Uint8Array | undefined>;
}
