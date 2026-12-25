/** @module Interface topsi:app/app@1.0.0 **/
export type DirectoryEntry = import('../topsi-core-types.js').DirectoryEntry;
export type FileInfo = import('../topsi-core-types.js').FileInfo;
export interface Init {
  args: Array<string>,
  cwd: string,
}
export interface Size {
  columns: number,
  rows: number,
}
export type Value = ValueNone | ValueBytes | ValueEntries | ValueInfo | ValueJson;
export interface ValueNone {
  tag: 'none',
}
export interface ValueBytes {
  tag: 'bytes',
  val: Uint8Array,
}
export interface ValueEntries {
  tag: 'entries',
  val: Array<DirectoryEntry>,
}
export interface ValueInfo {
  tag: 'info',
  val: FileInfo | undefined,
}
export interface ValueJson {
  tag: 'json',
  val: string,
}
export type Outcome = OutcomeValue | OutcomeError;
export interface OutcomeValue {
  tag: 'value',
  val: Value,
}
export interface OutcomeError {
  tag: 'error',
  val: string,
}
export interface Answer {
  id: number,
  outcome: Outcome,
}
export type Message = MessageInit | MessageStdin | MessageResize | MessageStop | MessageResult;
export interface MessageInit {
  tag: 'init',
  val: Init,
}
export interface MessageStdin {
  tag: 'stdin',
  val: string,
}
export interface MessageResize {
  tag: 'resize',
  val: Size,
}
export interface MessageStop {
  tag: 'stop',
}
export interface MessageResult {
  tag: 'result',
  val: Answer,
}
export interface ServiceCall {
  id: number,
  "interface": string,
  method: string,
  args: string,
}
/**
 * # Variants
 * 
 * ## `"read"`
 * 
 * ## `"write"`
 * 
 * ## `"list"`
 * 
 * ## `"stat"`
 * 
 * ## `"mkdir"`
 * 
 * ## `"remove"`
 */
export type FileOp = "read" | "write" | "list" | "stat" | "mkdir" | "remove";
export interface FileRequest {
  id: number,
  op: FileOp,
  path: string,
  value?: Uint8Array,
}
export type Effect = EffectWrite | EffectExit | EffectCall | EffectFs;
export interface EffectWrite {
  tag: 'write',
  val: string,
}
export interface EffectExit {
  tag: 'exit',
  val: number,
}
export interface EffectCall {
  tag: 'call',
  val: ServiceCall,
}
export interface EffectFs {
  tag: 'fs',
  val: FileRequest,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:app/app@1#instance';
  /**
   * This type does not have a public constructor.
   */
  private constructor();
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static create(): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  static restore(state: Uint8Array): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  step(message: Message): Array<Effect>;
  save(): Uint8Array;
  [Symbol.dispose](): void;
}
