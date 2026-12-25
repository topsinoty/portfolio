import type { createStateStore } from "~/lib/runtime/state";
import type { Kernel } from "~/lib/runtime/kernel";
import type { Link } from "~/lib/runtime/core";
import type { Platform } from "~/lib/runtime/ports";
import type { mountFiles } from "~/lib/runtime/kernel/files";
import type { Driver } from "~/lib/runtime/kernel/drivers";

import type { Command } from "~/lib/command";
import type { CatalogEntry, Definition } from "~/lib/runtime/pkgm";
import type * as z from "zod/mini";
import type { plan } from "~/lib/runtime/plan";
import type { placement } from "~/lib/runtime/schema";

export type Plan = Readonly<z.infer<typeof plan>>;

export type Installed = Plan["programs"][number];

type Commands = Readonly<Record<string, Pick<Command, "spec">>>;

export type Distro = Readonly<{
  watchdog: string;
  layout: string;
  access: string;
  packages: ReadonlyArray<CatalogEntry>;
  bin: Commands;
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
  files: Pick<Awaited<ReturnType<typeof mountFiles>>, "workspace">;
  state: ReturnType<typeof createStateStore>;
  driver: (name: string) => Promise<Link<Driver>>;
  reset: () => Promise<unknown>;
}>;

export type Placement = z.infer<typeof placement>;

export type Launch = Pick<Placement, "key" | "program" | "args">;
