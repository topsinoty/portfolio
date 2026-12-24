import type * as z from "zod/mini";
import type { Schedule } from "~/lib/runtime/kernel";
import type { browserVolume } from "~/boot/drivers/storage";
import type { startMachine } from "~/boot/browser";

import type { Display } from "~/boot/display/types";
import type { manifestSchema, indexSchema } from "~/boot/schema";

import type { Platform } from "~/lib/runtime/ports";
import type { HostMethods, Image, ModuleFile } from "~/lib/runtime/executable";
import type { createHosts } from "~/boot/drivers/hosts";

export type Source = Readonly<{
  read(file: ModuleFile): Promise<Uint8Array>;
  report(file: ModuleFile, load: () => Promise<string>): Promise<string>;
  file(path: string): Promise<Uint8Array>;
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

export interface BootLog {
  step(label: string, run: () => Promise<Done>): Promise<void>;
  artifact: Source["report"];
  lines(): ReadonlyArray<string>;
  note(line: string): void;
}

export type Done = Readonly<{
  bytes?: number;
  detail?: string;
}>;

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
  display?: Display;
}
