/** @module Interface topsi:core/types@1.0.0 **/
/**
 * # Variants
 * 
 * ## `"open"`
 * 
 * ## `"system"`
 * 
 * ## `"declared"`
 * 
 * ## `"ask"`
 */
export type Access = "open" | "system" | "declared" | "ask";
/**
 * # Variants
 * 
 * ## `"memory"`
 * 
 * ## `"http"`
 * 
 * ## `"opfs"`
 * 
 * ## `"indexeddb"`
 */
export type Backend = "memory" | "http" | "opfs" | "indexeddb";
export interface Write {
  path: string,
  value: Uint8Array,
}
export type Change = ChangeWrite | ChangeMkdir | ChangeRemove;
export interface ChangeWrite {
  tag: 'write',
  val: Write,
}
export interface ChangeMkdir {
  tag: 'mkdir',
  val: string,
}
export interface ChangeRemove {
  tag: 'remove',
  val: string,
}
/**
 * # Variants
 * 
 * ## `"directory"`
 * 
 * ## `"file"`
 */
export type Kind = "directory" | "file";
export interface DirectoryEntry {
  name: string,
  type: Kind,
  size: number,
}
export interface Rename {
  path: string,
  to: string,
}
export type Operation = OperationRename | OperationRestore;
export interface OperationRename {
  tag: 'rename',
  val: Rename,
}
export interface OperationRestore {
  tag: 'restore',
  val: string,
}
export type Edit = EditModify | EditMove;
export interface EditModify {
  tag: 'modify',
  val: Change,
}
export interface EditMove {
  tag: 'move',
  val: Operation,
}
export interface FileInfo {
  type: Kind,
  size: number,
}
export interface FsStatus {
  backend: Backend,
  revision: number,
  readOnly: boolean,
  reason?: string,
  error?: string,
  freeBytes?: number,
  label?: string,
}
export interface WatchPolicy {
  interval: number,
  deadline: number,
  budget: number,
}
