import type { missing } from "./missing.ts";

export type Backend = "memory" | "http" | "node" | "opfs" | "indexeddb";

export interface FileInfo {
  readonly type: "directory" | "file";
  readonly size: number;
}
export interface DirectoryEntry extends FileInfo {
  readonly name: string;
}
export interface IndexedFile {
  readonly path: string;
  readonly size: number;
}
export interface Base {
  readonly index: ReadonlyArray<IndexedFile>;
  readonly directories?: ReadonlyArray<string>;
  read(path: string): Promise<Uint8Array>;
}

export type StoredChange =
  | { readonly type: "write"; readonly path: string; readonly value: Uint8Array }
  | { readonly type: "remove" | "mkdir"; readonly path: string };
export type Edit =
  | StoredChange
  | { readonly type: "rename"; readonly path: string; readonly to: string }
  | { readonly type: "restore"; readonly path: string };
export interface OverlayOptions {
  readonly backend?: Backend;
  readonly readOnly?: boolean;
  readonly reason?: string;
  readonly revision?: number;
  readonly changes?: ReadonlyArray<StoredChange>;
  readonly persist?: (
    expected: number,
    revision: number,
    changes: ReadonlyArray<StoredChange>,
  ) => Promise<void>;
  readonly freeBytes?: () => number | undefined;
}
export interface FsStatus {
  readonly backend: Backend;
  readonly revision: number;
  readonly readOnly: boolean;
  readonly reason?: string;
  readonly error?: string;
  readonly freeBytes?: number;
}
export interface FsSnapshot {
  readonly revision: number;
  read(path: string): Uint8Array | undefined;
  entries(): ReadonlyArray<readonly [string, Uint8Array]>;
}
export interface FsTransaction {
  readonly baseRevision: number;
  read(path: string): Uint8Array | undefined;
  write(path: string, value: Uint8Array): void;
  remove(path: string): void;
  commit(): Promise<number>;
}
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
  snapshot(revision?: number, shouldInclude?: Selection): Promise<FsSnapshot>;
}
export interface FsAdapter extends FileSystem {
  begin(baseRevision?: number): Promise<FsTransaction>;
  changes(): ReadonlyArray<StoredChange>;
}
