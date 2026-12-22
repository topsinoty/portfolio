import type { createStateStore } from "~/usr/lib/runtime/state";
import type { Kernel, Registration } from "~/usr/lib/runtime/kernel";
import type { Link } from "~/usr/lib/runtime/core";
import type { Platform } from "~/usr/lib/runtime/ports";
import type { FsStatus } from "~/usr/lib/runtime/filesystem";

import type { Binding } from "~/usr/lib/command";
import type { CatalogEntry } from "@packages/pkgm/build/index.js";
export type Definition = { name: string; version: string; access: 'system' | 'open' | 'declared' | 'ask'; description: string; exports: string[]; methods: Record<string, unknown>; events: Record<string, unknown> };
import type * as z from "zod/mini";
import type { plan } from "~/usr/lib/runtime/plan";
import type { placement } from "~/usr/lib/runtime/schema";

export type Plan = Readonly<z.infer<typeof plan>>;

export type Installed = Plan["programs"][number];

export type Component = Pick<Binding, "globals"> &
  Pick<Registration, "name" | "package" | "kind"> &
  Partial<Pick<Registration, "read" | "write" | "uses">> &
  Readonly<{ driver?: string; server?: boolean; canSpawn?: boolean; canManage?: boolean }>;

export type Distro = Readonly<{
  system: string;
  packages: ReadonlyArray<CatalogEntry>;
  components: ReadonlyArray<Component>;
  commands: ReadonlyArray<Binding>;
  services: Readonly<Record<string, string>>;
  definition: (name: string) => Definition;
}>;

export interface TerminalControl {
  attach(pid: number, port: MessagePort): void;
  detach(pid: number): void;
}

export interface TerminalEvents {
  data(text: string): void;
  resize(columns: number, rows: number): void;
  interrupt(): void;
}

export interface TerminalOutput {
  write(text: string): void;
}

export type Ports = Readonly<{
  kernel: () => Pick<Kernel, "snapshot" | "setWindow">;
  platform: Link<Platform>;
  revision: (status: FsStatus) => void;
  state: ReturnType<typeof createStateStore>;
}>;

export type Placement = z.infer<typeof placement>;

export type Launch = Pick<Placement, "key" | "program" | "args">;
