import type { installation } from "./installation.ts";
import type { Volume } from "../../usr/lib/runtime/storage.ts";
import type { Files } from "../../../packages/core/src/index.ts";
import type { ReleaseInputs } from "../../../packages/release/src/index.ts";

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
