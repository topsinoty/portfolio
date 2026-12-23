/** @module Interface topsi:os/files@1.0.0 **/
export type Backend = import('../topsi-core-types.js').Backend;
export type Change = import('../topsi-core-types.js').Change;
export type DirectoryEntry = import('../topsi-core-types.js').DirectoryEntry;
export type Edit = import('../topsi-core-types.js').Edit;
export type FileInfo = import('../topsi-core-types.js').FileInfo;
export type FsStatus = import('../topsi-core-types.js').FsStatus;
export interface IndexedFile {
  path: string,
  size: number,
}
export interface FilesState {
  index: Array<IndexedFile>,
  directories: Array<string>,
  changes: Array<Change>,
  revision: number,
  readOnly: boolean,
  error?: string,
  backend: Backend,
  reason?: string,
}
export interface Read {
  request: number,
  path: string,
  revision?: number,
}
export interface RequestPath {
  request: number,
  path: string,
}
export interface Paths {
  request: number,
  revision?: number,
}
export interface Reset {
  request: number,
  expected: Array<Change>,
  ignored: string,
}
export interface Commit {
  request: number,
  expected: number,
  edits: Array<Edit>,
}
export interface Filled {
  path: string,
  bytes: Uint8Array,
}
export interface Unavailable {
  path: string,
  error: string,
}
export interface Unsaved {
  request: number,
  error: string,
}
export interface BeginTransaction {
  id: number,
  revision: number,
  entries: Array<[string, Uint8Array]>,
}
export interface TransactionPath {
  id: number,
  path: string,
}
export interface WriteTransaction {
  id: number,
  path: string,
  value: Uint8Array,
}
export type FilesMessage = FilesMessageRead | FilesMessageStat | FilesMessageList | FilesMessagePaths | FilesMessageStatus | FilesMessageChanges | FilesMessageIndexed | FilesMessageReset | FilesMessageCommit | FilesMessageFilled | FilesMessageUnavailable | FilesMessagePersisted | FilesMessageUnsaved | FilesMessageBeginTransaction | FilesMessageReadTransaction | FilesMessageWriteTransaction | FilesMessageRemoveTransaction | FilesMessageTakeTransaction | FilesMessageDropTransaction;
export interface FilesMessageRead {
  tag: 'read',
  val: Read,
}
export interface FilesMessageStat {
  tag: 'stat',
  val: RequestPath,
}
export interface FilesMessageList {
  tag: 'list',
  val: RequestPath,
}
export interface FilesMessagePaths {
  tag: 'paths',
  val: Paths,
}
export interface FilesMessageStatus {
  tag: 'status',
  val: number,
}
export interface FilesMessageChanges {
  tag: 'changes',
  val: number,
}
export interface FilesMessageIndexed {
  tag: 'indexed',
  val: RequestPath,
}
export interface FilesMessageReset {
  tag: 'reset',
  val: Reset,
}
export interface FilesMessageCommit {
  tag: 'commit',
  val: Commit,
}
export interface FilesMessageFilled {
  tag: 'filled',
  val: Filled,
}
export interface FilesMessageUnavailable {
  tag: 'unavailable',
  val: Unavailable,
}
export interface FilesMessagePersisted {
  tag: 'persisted',
  val: number,
}
export interface FilesMessageUnsaved {
  tag: 'unsaved',
  val: Unsaved,
}
export interface FilesMessageBeginTransaction {
  tag: 'begin-transaction',
  val: BeginTransaction,
}
export interface FilesMessageReadTransaction {
  tag: 'read-transaction',
  val: TransactionPath,
}
export interface FilesMessageWriteTransaction {
  tag: 'write-transaction',
  val: WriteTransaction,
}
export interface FilesMessageRemoveTransaction {
  tag: 'remove-transaction',
  val: TransactionPath,
}
export interface FilesMessageTakeTransaction {
  tag: 'take-transaction',
  val: number,
}
export interface FilesMessageDropTransaction {
  tag: 'drop-transaction',
  val: number,
}
export type Answer = AnswerBytes | AnswerInfo | AnswerEntries | AnswerPaths | AnswerRevision | AnswerStatus | AnswerIndexed | AnswerChanges;
export interface AnswerBytes {
  tag: 'bytes',
  val: Uint8Array,
}
export interface AnswerInfo {
  tag: 'info',
  val: FileInfo | undefined,
}
export interface AnswerEntries {
  tag: 'entries',
  val: Array<DirectoryEntry>,
}
export interface AnswerPaths {
  tag: 'paths',
  val: Array<string>,
}
export interface AnswerRevision {
  tag: 'revision',
  val: number,
}
export interface AnswerStatus {
  tag: 'status',
  val: FsStatus,
}
export interface AnswerIndexed {
  tag: 'indexed',
  val: boolean,
}
export interface AnswerChanges {
  tag: 'changes',
  val: Array<Change>,
}
export interface Reply {
  request: number,
  answer: Answer,
}
export interface Rejected {
  request: number,
  error: string,
}
export interface Persist {
  request: number,
  expected: number,
  revision: number,
  changes: Array<Change>,
}
export interface TransactionValue {
  id: number,
  value?: Uint8Array,
}
export interface TransactionEdits {
  id: number,
  revision: number,
  edits: Array<Edit>,
}
export type FilesEffect = FilesEffectReply | FilesEffectRejected | FilesEffectFetch | FilesEffectPersist | FilesEffectTransactionBegun | FilesEffectTransactionValue | FilesEffectTransactionChanged | FilesEffectTransactionEdits | FilesEffectTransactionDropped;
export interface FilesEffectReply {
  tag: 'reply',
  val: Reply,
}
export interface FilesEffectRejected {
  tag: 'rejected',
  val: Rejected,
}
export interface FilesEffectFetch {
  tag: 'fetch',
  val: string,
}
export interface FilesEffectPersist {
  tag: 'persist',
  val: Persist,
}
export interface FilesEffectTransactionBegun {
  tag: 'transaction-begun',
  val: number,
}
export interface FilesEffectTransactionValue {
  tag: 'transaction-value',
  val: TransactionValue,
}
export interface FilesEffectTransactionChanged {
  tag: 'transaction-changed',
  val: number,
}
export interface FilesEffectTransactionEdits {
  tag: 'transaction-edits',
  val: TransactionEdits,
}
export interface FilesEffectTransactionDropped {
  tag: 'transaction-dropped',
  val: number,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:os/files@1#instance';
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static create(config: FilesState): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static restore(state: FilesState): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  step(message: FilesMessage): Array<FilesEffect>;
  save(): FilesState;
  [Symbol.dispose](): void;
}
