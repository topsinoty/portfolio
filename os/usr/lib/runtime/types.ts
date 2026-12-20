import type { createStateStore } from "./state.ts";
import type { Kernel, Registration } from "../../../../packages/kernel/src/index.ts";
import type { Link } from "../../../../packages/core/src/index.ts";
import type { Platform } from "./ports.ts";
import type { FsStatus } from "../../../../packages/fs/src/index.ts";

import type { Binding } from "../../../../packages/shell/src/index.ts";
import type { CatalogEntry, Definition } from "../../../../packages/pkgm/src/index.ts";
import type * as z from "zod/mini";
import type { plan } from "./plan.ts";
import type { placement } from "./schema.ts";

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
