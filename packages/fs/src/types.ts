import type { fileMethods } from "./port.ts";
import type { DBSchema } from "idb";
import type * as z from "zod/mini";

import type { recordSchema } from "./workspace.ts";

import type { Fingerprint } from "../../core/src/index.ts";
import type { missing } from "./missing.ts";

export type Backend = "memory" | "http" | "node" | "opfs" | "indexeddb";

export type FileInfo = Readonly<{
  type: "directory" | "file";
  size: number;
}>;
export type DirectoryEntry = FileInfo &
  Readonly<{
    name: string;
  }>;
export type IndexedFile = Readonly<{
  path: string;
  size: number;
}>;
export type Base = Readonly<{
  index: ReadonlyArray<IndexedFile>;
  directories?: ReadonlyArray<string>;
  read(path: string): Promise<Uint8Array>;
}>;

export type StoredChange =
  | Readonly<{ type: "write"; path: string; value: Uint8Array }>
  | Readonly<{ type: "remove" | "mkdir"; path: string }>;
export type Edit =
  | StoredChange
  | Readonly<{ type: "rename"; path: string; to: string }>
  | Readonly<{ type: "restore"; path: string }>;
export type OverlayOptions = Readonly<{
  backend?: Backend;
  readOnly?: boolean;
  reason?: string;
  revision?: number;
  changes?: ReadonlyArray<StoredChange>;
  persist?: (
    expected: number,
    revision: number,
    changes: ReadonlyArray<StoredChange>,
  ) => Promise<void>;
  freeBytes?: () => number | undefined;
}>;
export type FsStatus = Readonly<{
  backend: Backend;
  revision: number;
  readOnly: boolean;
  reason?: string;
  error?: string;
  freeBytes?: number;
}>;
export type FsSnapshot = Readonly<{
  revision: number;
  read(path: string): Uint8Array | undefined;
  entries(): ReadonlyArray<readonly [string, Uint8Array]>;
}>;
export type FsTransaction = Readonly<{
  baseRevision: number;
  read(path: string): Uint8Array | undefined;
  write(path: string, value: Uint8Array): void;
  remove(path: string): void;
  commit(): Promise<number>;
}>;
export type Selection = (path: string) => boolean;
export interface FileSystem {
  read(path: string): Promise<Uint8Array>;
  write(path: string, value: Uint8Array): Promise<number>;
  list(path: string): Promise<Array<DirectoryEntry>>;
  stat(path: string): Promise<FileInfo | typeof missing>;
  remove(path: string): Promise<number>;
  mkdir(path: string): Promise<number>;
  rename(from: string, to: string): Promise<number>;
  commit(expectedRevision: number, edits: ReadonlyArray<Edit>): Promise<number>;
  status(): FsStatus;
  paths(revision?: number): Promise<Array<string>>;
  snapshot(revision?: number, shouldInclude?: Selection): Promise<FsSnapshot>;
}
export interface FsAdapter extends FileSystem {
  begin(baseRevision?: number): Promise<FsTransaction>;
  changes(): ReadonlyArray<StoredChange>;
}

export interface RemoteFile extends IndexedFile, Fingerprint {}

export type Directory = Readonly<{
  type: "directory";
  size: 0;
}>;

export type File = Readonly<{
  type: "file";
  size: number;
  value?: Uint8Array;
}>;

export type Tree = Map<string, Directory | File>;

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

export type FileMethods = ReturnType<typeof fileMethods>;

export type RemoteFiles = Readonly<{
  fs: FileSystem;
  update(status: FsStatus): void;
}>;
