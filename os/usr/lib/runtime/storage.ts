import type { Base, FsStatus, StoredChange, OverlayOptions } from "~/usr/lib/runtime/filesystem";
import type { BuildOptions } from "@packages/site-build";
import type { Manifest as ReleaseManifest } from "@packages/release/build/index.js";
import type { Files } from "~/usr/lib/runtime/core";

export type Volume = Readonly<{
  index: Base["index"];
  status: FsStatus;
  changes: ReadonlyArray<StoredChange>;
  options: BuildOptions;
  manifest: ReleaseManifest;
}>;

export interface Storage {
  mount(): Volume | Promise<Volume>;
  read: Base["read"];
  save(
    ...parameters: Parameters<NonNullable<OverlayOptions["persist"]>>
  ): Promise<number | undefined>;
  staged(): Promise<Files>;
}
