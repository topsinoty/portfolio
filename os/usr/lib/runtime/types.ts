import type { createStateStore } from "~/usr/lib/runtime/state";
import type { Kernel, Registration } from "~/usr/lib/runtime/kernel";
import type { Link } from "~/usr/lib/runtime/core";
import type { Platform } from "~/usr/lib/runtime/ports";
import type { mountFiles } from "~/usr/lib/runtime/kernel/files";

import type { Binding } from "~/usr/lib/command";
import type { CatalogEntry, Definition } from "~/usr/lib/runtime/pkgm";
import type * as z from "zod/mini";
import type { plan } from "~/usr/lib/runtime/plan";
import type { placement } from "~/usr/lib/runtime/schema";

export type Plan = Readonly<z.infer<typeof plan>>;

export type Installed = Plan["programs"][number];

export type Component = Pick<Registration, "name" | "kind"> &
  Partial<Pick<Registration, "package" | "read" | "write" | "uses">> &
  Readonly<{
    provides?: string;
    driver?: string;
    canSpawn?: boolean;
    canManage?: boolean;
  }>;

export type Distro = Readonly<{
  system: string;
  packages: ReadonlyArray<CatalogEntry>;
  components: ReadonlyArray<Component>;
  commands: ReadonlyArray<Binding>;
  services: Readonly<Record<string, string>>;
  terminals: boolean;
  definition: (name: string) => Definition;
}>;

export type TerminalSink = (pid: number, window: string | undefined, port: MessagePort) => void;

export interface TerminalEvents {
  data(text: string): void;
  resize(columns: number, rows: number): void;
  interrupt(): void;
}

export interface TerminalOutput {
  write(text: string): void;
}

export type Ports = Readonly<{
  kernel: () => Pick<Kernel, "snapshot">;
  platform: Link<Platform>;
  files: Pick<Awaited<ReturnType<typeof mountFiles>>, "workspace" | "options">;
  state: ReturnType<typeof createStateStore>;
}>;

export type Placement = z.infer<typeof placement>;

export type Launch = Pick<Placement, "key" | "program" | "args">;
