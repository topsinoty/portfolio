import type { Base, FsStatus, StoredChange, OverlayOptions } from "~/usr/lib/runtime/filesystem";
import type { BuildOptions } from "@packages/site-build";
import type { ReleaseManifest } from "@packages/release";
import type { Files } from "@packages/core";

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
