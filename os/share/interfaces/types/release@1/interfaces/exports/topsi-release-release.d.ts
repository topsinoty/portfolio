/** @module Interface topsi:release/release@1.0.0 **/
export interface ManifestInput {
  releaseId: string,
  commit: string,
  sourceDateEpoch: bigint,
}
export interface SourceIdentity {
  commit: string,
  sourceDateEpoch: bigint,
  tracked: Array<[string, string]>,
  local: Array<[string, string]>,
}
export interface ReleaseParts {
  releaseId: string,
  source: SourceIdentity,
  pages: Array<[string, Uint8Array]>,
  os: Array<[string, Uint8Array]>,
  runtime: Array<[string, Uint8Array]>,
}
export type Message = MessageAssembleRelease;
export interface MessageAssembleRelease {
  tag: 'assemble-release',
  val: ReleaseParts,
}
export type Effect = EffectFiles;
export interface EffectFiles {
  tag: 'files',
  val: Array<[string, Uint8Array]>,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:release/release@1#instance';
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
