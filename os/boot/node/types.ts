import type { installation } from "~/boot/node/installation";
import type { Volume } from "~/lib/runtime/storage";
import type { Files } from "~/lib/runtime/core";
import type { ReleaseInputs } from "~/lib/runtime/release";

export interface Output {
  write(value: string): void;
}

export type Installed = Awaited<ReturnType<typeof installation>>;

export type Inputs = Pick<Volume, "options"> &
  Readonly<{
    os: Files;
    identity: ReleaseInputs;
    write(text: string): void;
    deliver?: (files: Files) => void;
  }>;
