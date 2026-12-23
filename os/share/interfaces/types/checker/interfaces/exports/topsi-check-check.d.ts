/** @module Interface topsi:check/check@1.0.0 **/
export interface Request {
  bytes: Uint8Array,
  interfaces: Array<[string, string]>,
  provides: Array<string>,
  granted: Array<string>,
}
export type Message = MessageCheck;
export interface MessageCheck {
  tag: 'check',
  val: Request,
}
export type Effect = EffectChecked | EffectRefused;
export interface EffectChecked {
  tag: 'checked',
}
export interface EffectRefused {
  tag: 'refused',
  val: string,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:check/check@1#instance';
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
