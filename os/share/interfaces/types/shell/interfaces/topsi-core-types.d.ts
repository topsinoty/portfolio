/** @module Interface topsi:core/types@1.0.0 **/
export interface WriteFile {
  path: string,
  bytes: Uint8Array,
}
export interface Spawn {
  path: string,
  args: Array<string>,
  cwd: string,
  env: Array<[string, string]>,
}
export type Call = CallStatus | CallStat | CallRead | CallList | CallWrite | CallWorkspace | CallClock | CallSpawn | CallWait | CallKill | CallChdir;
export interface CallStatus {
  tag: 'status',
}
export interface CallStat {
  tag: 'stat',
  val: string,
}
export interface CallRead {
  tag: 'read',
  val: string,
}
export interface CallList {
  tag: 'list',
  val: string,
}
export interface CallWrite {
  tag: 'write',
  val: WriteFile,
}
export interface CallWorkspace {
  tag: 'workspace',
}
export interface CallClock {
  tag: 'clock',
}
export interface CallSpawn {
  tag: 'spawn',
  val: Spawn,
}
export interface CallWait {
  tag: 'wait',
  val: number,
}
export interface CallKill {
  tag: 'kill',
  val: number,
}
export interface CallChdir {
  tag: 'chdir',
  val: string,
}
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
export interface FsStatus {
  backend: Backend,
  revision: number,
  readOnly: boolean,
  reason?: string,
  error?: string,
  freeBytes?: number,
  label?: string,
}
/**
 * # Variants
 * 
 * ## `"directory"`
 * 
 * ## `"file"`
 */
export type Kind = "directory" | "file";
export interface FileInfo {
  type: Kind,
  size: number,
}
export interface DirectoryEntry {
  name: string,
  type: Kind,
  size: number,
}
export interface Workspace {
  baseRelease: string,
  changes: number,
  backend: Backend,
}
export interface Clock {
  now: number,
  time: string,
}
export type Reply = ReplyStatus | ReplyInfo | ReplyBytes | ReplyEntries | ReplyRevision | ReplyWorkspace | ReplyClock | ReplySpawned | ReplyExited | ReplyCwd | ReplyDone;
export interface ReplyStatus {
  tag: 'status',
  val: FsStatus,
}
export interface ReplyInfo {
  tag: 'info',
  val: FileInfo | undefined,
}
export interface ReplyBytes {
  tag: 'bytes',
  val: Uint8Array,
}
export interface ReplyEntries {
  tag: 'entries',
  val: Array<DirectoryEntry>,
}
export interface ReplyRevision {
  tag: 'revision',
  val: number,
}
export interface ReplyWorkspace {
  tag: 'workspace',
  val: Workspace,
}
export interface ReplyClock {
  tag: 'clock',
  val: Clock,
}
export interface ReplySpawned {
  tag: 'spawned',
  val: number,
}
export interface ReplyExited {
  tag: 'exited',
  val: number,
}
export interface ReplyCwd {
  tag: 'cwd',
  val: string,
}
export interface ReplyDone {
  tag: 'done',
}
export type Outcome = OutcomeReplied | OutcomeFailed;
export interface OutcomeReplied {
  tag: 'replied',
  val: Reply,
}
export interface OutcomeFailed {
  tag: 'failed',
  val: string,
}
export interface Journal {
  known: Array<[Call, Outcome]>,
  wanted: Array<Call>,
  pending: Array<[number, Call]>,
  detached: Uint32Array,
  last: number,
}
