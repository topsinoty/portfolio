import type { Base, FsStatus, StoredChange, OverlayOptions } from "~/lib/runtime/filesystem";
import type { ReleaseManifest } from "~/lib/runtime/release";

export type Volume = Readonly<{
  index: Base["index"];
  status: FsStatus;
  changes: ReadonlyArray<StoredChange>;
  manifest: ReleaseManifest;
}>;

export interface Storage {
  mount(): Volume | Promise<Volume>;
  read: Base["read"];
  save(
    ...parameters: Parameters<NonNullable<OverlayOptions["persist"]>>
  ): Promise<number | undefined>;
}
