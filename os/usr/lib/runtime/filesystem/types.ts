import type * as Native from "@packages/fs";
import type { fileMethods } from "~/usr/lib/runtime/filesystem/port";

import type { missing } from "~/usr/lib/runtime/filesystem/missing";

export type Backend = "memory" | "http" | "opfs" | "indexeddb";

export type FileInfo = Readonly<Native.FileInfo>;
export type DirectoryEntry = Readonly<Native.DirectoryEntry>;
export type IndexedFile = Readonly<Native.IndexedFile>;
export type Base = Readonly<{
  index: ReadonlyArray<IndexedFile>;
  directories?: ReadonlyArray<string>;
  read(path: string): Promise<Uint8Array>;
}>;

export type StoredChange = Readonly<Native.Change>;
export type Edit = Readonly<Native.Edit>;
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
  close(): void;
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

export type FileMethods = ReturnType<typeof fileMethods>;

export type RemoteFiles = Readonly<{
  fs: FileSystem;
  update(status: FsStatus): void;
}>;
