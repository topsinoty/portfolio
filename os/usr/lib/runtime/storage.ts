import type {
  Base,
  FsStatus,
  StoredChange,
  OverlayOptions,
} from "../../../../packages/fs/src/index.ts";
import type { BuildOptions } from "../../../../packages/site-build/src/index.ts";
import type { ReleaseManifest } from "../../../../packages/release/src/index.ts";
import type { Files } from "../../../../packages/core/src/index.ts";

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
