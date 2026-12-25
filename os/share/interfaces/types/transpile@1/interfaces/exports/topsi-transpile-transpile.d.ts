/** @module Interface topsi:transpile/transpile@1.0.0 **/
export type Message = MessageTranspile;
export interface MessageTranspile {
  tag: 'transpile',
  val: Uint8Array,
}
export type Effect = EffectTranspiled | EffectFailed;
export interface EffectTranspiled {
  tag: 'transpiled',
  val: string,
}
export interface EffectFailed {
  tag: 'failed',
  val: string,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:transpile/transpile@1#instance';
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
  static restore(): Instance;
  /**
  * @throws {Error & { payload: string }} The error of the result, as the `payload` of the thrown error.
  */
  step(message: Message): Array<Effect>;
  save(): void;
  [Symbol.dispose](): void;
}
