import type { installation } from "@tools/installation";
import type { Files } from "~/lib/runtime/core";
import type { ReleaseManifest } from "~/lib/runtime/release";

export interface Output {
  write(value: string): void;
}

export type Installed = Awaited<ReturnType<typeof installation>>;

export type Inputs = Readonly<{
  os: Files;
  identity: ReleaseManifest;
  write(text: string): void;
}>;
