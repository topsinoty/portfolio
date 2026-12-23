import type { installation } from "~/boot/node/installation";
import type { Files } from "~/lib/runtime/core";
import type { ReleaseInputs } from "~/lib/runtime/release";

export interface Output {
  write(value: string): void;
}

export type Installed = Awaited<ReturnType<typeof installation>>;

export type Inputs = Readonly<{
  os: Files;
  identity: ReleaseInputs;
  write(text: string): void;
}>;
