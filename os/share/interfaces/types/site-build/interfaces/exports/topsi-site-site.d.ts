/** @module Interface topsi:site/site@1.0.0 **/
export type Profiles = import('../topsi-core-types.js').Profiles;
export interface BuildOptions {
  profiles: Profiles,
  sourceDateEpoch: bigint,
  releaseId: string,
  origin: string,
  base: string,
  features: Array<[string, boolean]>,
}
export interface BuildRequest {
  files: Array<[string, Uint8Array]>,
  options: BuildOptions,
}
/**
 * # Variants
 * 
 * ## `"parse"`
 * 
 * ## `"schema"`
 * 
 * ## `"ref"`
 * 
 * ## `"fact"`
 * 
 * ## `"template"`
 * 
 * ## `"missing"`
 * 
 * ## `"profile"`
 * 
 * ## `"path"`
 * 
 * ## `"limit"`
 * 
 * ## `"todo"`
 */
export type Code = "parse" | "schema" | "ref" | "fact" | "template" | "missing" | "profile" | "path" | "limit" | "todo";
/**
 * # Variants
 * 
 * ## `"error"`
 * 
 * ## `"warning"`
 */
export type Severity = "error" | "warning";
export interface Diagnostic {
  code: Code,
  severity: Severity,
  path: string,
  message: string,
  line: number,
  column: number,
}
export interface BuildResponse {
  files: Array<[string, Uint8Array]>,
  diagnostics: Array<Diagnostic>,
  ok: boolean,
}
export type Message = MessageBuild;
export interface MessageBuild {
  tag: 'build',
  val: BuildRequest,
}
export type Effect = EffectBuilt;
export interface EffectBuilt {
  tag: 'built',
  val: BuildResponse,
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:site/site@1#instance';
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
