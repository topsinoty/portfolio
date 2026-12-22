import type { DBSchema } from "idb";
import type * as z from "zod/mini";
import type { Fingerprint } from "~/usr/lib/runtime/core";
import type { IndexedFile, OverlayOptions } from "~/usr/lib/runtime/filesystem";
import type { recordSchema } from "~/boot/workspace/record";

export interface RemoteFile extends IndexedFile, Fingerprint {}

export type Store = Readonly<{
  backend: "opfs" | "indexeddb";
  read(key: string): Promise<Uint8Array | undefined>;
  write(key: string, bytes: Uint8Array): Promise<void>;
  close(): void;
}>;

export interface StoragePlatform {
  now(): number;
  id(): string;
  canLock(): boolean;
  writerLock(): Promise<(() => void) | undefined>;
  selectStore(): Promise<Store | undefined>;
  rememberStore(store: Store): void;
  hasSavedStore(): boolean;
  freeBytes(): Promise<number | undefined>;
  onLeave(close: () => void): () => void;
}

export type WorkspaceRecord = z.infer<typeof recordSchema>;

export type WorkspaceBase = Pick<WorkspaceRecord, "baseRelease" | "baseCommit">;

export type Workspace = Readonly<{
  options: OverlayOptions;
  record(): WorkspaceRecord;
  reset(base: WorkspaceBase): Promise<void>;
  close(): void;
}>;

export interface Database extends DBSchema {
  files: { key: string; value: Uint8Array };
}
