import type { installation } from "./installation.ts";
import type { Volume } from "../../os/usr/lib/runtime/storage.ts";
import type { Files } from "../../packages/core/src/index.ts";
import type { ReleaseInputs } from "../../packages/release/src/index.ts";

export interface Output {
  write(value: string): void;
}

export type ReleaseOptions = Readonly<{
  profiles: "all" | ReadonlyArray<string>;
  origin: string;
  base: string;
  features: Readonly<Record<string, boolean>>;
}>;

export type SourceIdentity = Readonly<{
  commit: string;
  sourceDateEpoch: number;
  tracked: ReadonlyMap<string, string>;
  isDirty: boolean;
}>;

export type OsEntry = Readonly<{
  path: string;
  size: number;
  sha256: string;
  kind: "tracked" | "generated" | "installed";
  blob?: string;
}>;

export type ReleaseParts = Readonly<{
  releaseId: string;
  source: SourceIdentity;
  pages: Files;
  os: Files;
  installed: Files;
  runtime: Files;
}>;

export type Handler = (request: Request) => Promise<Response>;

export type OriginMap = Readonly<{
  site: string;
  preview: string;
  runner: string;
  auth: string;
  github: string;
}>;

export type Running = Readonly<{
  origins: OriginMap;
  close: () => Promise<void>;
}>;

export type Installed = Awaited<ReturnType<typeof installation>>;

export type Inputs = Pick<Volume, "options"> &
  Readonly<{
    os: Files;
    identity: ReleaseInputs;
    write(text: string): void;
    deliver?: (files: Files) => void;
  }>;
