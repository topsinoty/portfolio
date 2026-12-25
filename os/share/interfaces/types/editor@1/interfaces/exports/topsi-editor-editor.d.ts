/** @module Interface topsi:editor/editor@1.0.0 **/
export type Call = import('../topsi-core-types.js').Call;
export type Reply = import('../topsi-core-types.js').Reply;
/**
 * # Variants
 * 
 * ## `"empty"`
 * 
 * ## `"saved"`
 * 
 * ## `"pending"`
 * 
 * ## `"memory"`
 * 
 * ## `"failed"`
 * 
 * ## `"read-only"`
 */
export type Status = "empty" | "saved" | "pending" | "memory" | "failed" | "read-only";
export interface State {
  path?: string,
  line: number,
  value: string,
  status: Status,
  error?: string,
}
export interface Open {
  path: string,
  line?: number,
}
export interface Replied {
  request: number,
  reply: Reply,
}
export interface Failed {
  request: number,
  error: string,
}
export type Message = MessageOpen | MessageEdit | MessageSave | MessageReplied | MessageFailed;
export interface MessageOpen {
  tag: 'open',
  val: Open,
}
export interface MessageEdit {
  tag: 'edit',
  val: string,
}
export interface MessageSave {
  tag: 'save',
}
export interface MessageReplied {
  tag: 'replied',
  val: Replied,
}
export interface MessageFailed {
  tag: 'failed',
  val: Failed,
}
export interface Request {
  request: number,
  call: Call,
}
export interface Refused {
  path: string,
  error: string,
}
export type Effect = EffectCall | EffectRender | EffectOpened | EffectRefused | EffectSaved;
export interface EffectCall {
  tag: 'call',
  val: Request,
}
export interface EffectRender {
  tag: 'render',
  val: State,
}
export interface EffectOpened {
  tag: 'opened',
  val: string,
}
export interface EffectRefused {
  tag: 'refused',
  val: Refused,
}
export interface EffectSaved {
  tag: 'saved',
  val: Status,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:editor/editor@1#instance';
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
  static restore(state: State): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  step(message: Message): Array<Effect>;
  save(): State;
  [Symbol.dispose](): void;
}
