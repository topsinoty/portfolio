/** @module Interface topsi:release/release@1.0.0 **/
export type Profiles = import('../topsi-core-types.js').Profiles;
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
export interface ReleaseOptions {
  profiles: Profiles,
  origin: string,
  base: string,
  features: Array<[string, boolean]>,
}
export interface ManifestFile {
  path: string,
  size: number,
  sha256: string,
}
export interface Manifest {
  releaseId: string,
  commit: string,
  sourceDateEpoch: bigint,
  files: Array<ManifestFile>,
}
export interface Verification {
  ok: boolean,
  missing: Array<string>,
  extra: Array<string>,
  changed: Array<string>,
}
export interface ReleaseId {
  source: SourceIdentity,
  locks: Array<[string, Uint8Array]>,
  node: string,
  options: ReleaseOptions,
}
export interface CreateManifest {
  files: Array<[string, Uint8Array]>,
  inputs: ManifestInput,
}
export interface VerifyManifest {
  files: Array<[string, Uint8Array]>,
  manifest: Manifest,
}
export type Message = MessageAssembleRelease | MessageReleaseId | MessageCreateManifest | MessageVerifyManifest;
export interface MessageAssembleRelease {
  tag: 'assemble-release',
  val: ReleaseParts,
}
export interface MessageReleaseId {
  tag: 'release-id',
  val: ReleaseId,
}
export interface MessageCreateManifest {
  tag: 'create-manifest',
  val: CreateManifest,
}
export interface MessageVerifyManifest {
  tag: 'verify-manifest',
  val: VerifyManifest,
}
export type Effect = EffectFiles | EffectIdentity | EffectManifest | EffectVerification;
export interface EffectFiles {
  tag: 'files',
  val: Array<[string, Uint8Array]>,
}
export interface EffectIdentity {
  tag: 'identity',
  val: string,
}
export interface EffectManifest {
  tag: 'manifest',
  val: Manifest,
}
export interface EffectVerification {
  tag: 'verification',
  val: Verification,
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
