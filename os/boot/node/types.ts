import type { installation } from "~/boot/node/installation";
import type { Volume } from "~/usr/lib/runtime/storage";
export type Files = ReadonlyMap<string, Uint8Array>;
export type { ManifestInput as ReleaseInputs } from "@packages/release/build/index.js";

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
