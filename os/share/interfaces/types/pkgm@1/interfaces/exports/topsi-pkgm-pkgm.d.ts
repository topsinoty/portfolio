/** @module Interface topsi:pkgm/pkgm@1.0.0 **/
export interface Definition {
  name: string,
  version: string,
  description: string,
  methods: Array<string>,
}
/**
 * # Variants
 * 
 * ## `"component"`
 */
export type PackageFormat = "component";
export interface Descriptor {
  id: string,
  version: string,
  format: PackageFormat,
  provides: Array<string>,
  requires?: Array<string>,
  uses?: Array<string>,
  commands?: Array<string>,
  memory?: string,
  read?: Array<string>,
  write?: Array<string>,
  interfaces?: string,
}
export interface CatalogEntry {
  id: string,
  version: string,
  format: PackageFormat,
  provides: Array<string>,
  requires?: Array<string>,
  uses?: Array<string>,
  commands?: Array<string>,
  memory?: string,
  read?: Array<string>,
  write?: Array<string>,
  interfaces?: string,
  url: string,
  wit?: Array<[string, string]>,
}
export interface SourceSpec {
  url: string,
  version: string,
}
export type Source =
  | SourceUrl
  | {
    tag: 'spec',
    val: SourceSpec,
  };
export interface SourceUrl {
  tag: 'url',
  val: string,
}
export interface Packages {
  boot: Array<string>,
  build: Array<string>,
  sources?: Array<[string, Source]>,
  published?: string,
}
/**
 * # Variants
 * 
 * ## `"boot"`
 * 
 * ## `"build"`
 */
export type LockKind = "boot" | "build";
export interface Lock {
  version: number,
  kind: LockKind,
  packages: Array<CatalogEntry>,
}
/**
 * # Variants
 * 
 * ## `"descriptor"`
 * 
 * ## `"catalog-entry"`
 * 
 * ## `"packages"`
 * 
 * ## `"lock"`
 * 
 * ## `"definition"`
 */
export type MetadataKind = "descriptor" | "catalog-entry" | "packages" | "lock" | "definition";
export type Metadata = MetadataDescriptor | MetadataCatalogEntry | MetadataPackages | MetadataLock | MetadataDefinition;
export interface MetadataDescriptor {
  tag: 'descriptor',
  val: Descriptor,
}
export interface MetadataCatalogEntry {
  tag: 'catalog-entry',
  val: CatalogEntry,
}
export interface MetadataPackages {
  tag: 'packages',
  val: Packages,
}
export interface MetadataLock {
  tag: 'lock',
  val: Lock,
}
export interface MetadataDefinition {
  tag: 'definition',
  val: Definition,
}
export interface Parse {
  kind: MetadataKind,
  value: string,
}
export interface VerifyLock {
  expected: string,
  bytes: Uint8Array,
}
export interface PackageKey {
  id: string,
  version: string,
}
export interface SourceAddress {
  source: Source,
  pinned?: string,
}
export interface AcceptRelease {
  id?: string,
  source: Source,
  address: string,
  record: string,
  available: Array<string>,
}
export interface Accepted {
  entry: CatalogEntry,
  fetch: Array<[string, string]>,
}
export interface Removable {
  id: string,
  records: Array<string>,
}
export interface Grants {
  read: Array<string>,
  write: Array<string>,
  uses: Array<string>,
}
export interface App {
  entry: CatalogEntry,
  granted: Grants,
}
export interface Describe {
  granted: Grants,
  interfaces: Array<[string, string]>,
}
export interface Check {
  id: string,
  bytes: Uint8Array,
  interfaces: Array<[string, string]>,
  brought: Array<[string, string]>,
  provides: Array<string>,
  granted: Array<string>,
}
export type Message = MessageResolve | MessageParse | MessageVerifyLock | MessagePackageKey | MessageLink | MessageModulePlan | MessageArchive | MessageLockFetches | MessageLock | MessageSourceAddress | MessageAcceptRelease | MessageAppRecord | MessageReadApp | MessageDescribe | MessageCheck | MessageRemovable;
export interface MessageResolve {
  tag: 'resolve',
  val: string,
}
export interface MessageParse {
  tag: 'parse',
  val: Parse,
}
export interface MessageVerifyLock {
  tag: 'verify-lock',
  val: VerifyLock,
}
export interface MessagePackageKey {
  tag: 'package-key',
  val: PackageKey,
}
export interface MessageLink {
  tag: 'link',
  val: string,
}
export interface MessageModulePlan {
  tag: 'module-plan',
  val: string,
}
export interface MessageArchive {
  tag: 'archive',
  val: string,
}
export interface MessageLockFetches {
  tag: 'lock-fetches',
  val: string,
}
export interface MessageLock {
  tag: 'lock',
  val: string,
}
export interface MessageSourceAddress {
  tag: 'source-address',
  val: SourceAddress,
}
export interface MessageAcceptRelease {
  tag: 'accept-release',
  val: AcceptRelease,
}
export interface MessageAppRecord {
  tag: 'app-record',
  val: string,
}
export interface MessageReadApp {
  tag: 'read-app',
  val: string,
}
export interface MessageDescribe {
  tag: 'describe',
  val: Describe,
}
export interface MessageCheck {
  tag: 'check',
  val: Check,
}
export interface MessageRemovable {
  tag: 'removable',
  val: Removable,
}
export type Effect = EffectResolved | EffectParsed | EffectPackageKey | EffectLinked | EffectFailed | EffectModulePlan | EffectArchived | EffectLockFetches | EffectLocked | EffectSourceAddress | EffectAppRecord | EffectApp | EffectDescribed | EffectChecked | EffectAccepted | EffectRemovable;
export interface EffectResolved {
  tag: 'resolved',
  val: string,
}
export interface EffectParsed {
  tag: 'parsed',
  val: Metadata,
}
export interface EffectPackageKey {
  tag: 'package-key',
  val: string,
}
export interface EffectLinked {
  tag: 'linked',
  val: string,
}
export interface EffectFailed {
  tag: 'failed',
  val: string,
}
export interface EffectModulePlan {
  tag: 'module-plan',
  val: string,
}
export interface EffectArchived {
  tag: 'archived',
  val: string,
}
export interface EffectLockFetches {
  tag: 'lock-fetches',
  val: string,
}
export interface EffectLocked {
  tag: 'locked',
  val: string,
}
export interface EffectSourceAddress {
  tag: 'source-address',
  val: string | undefined,
}
export interface EffectAppRecord {
  tag: 'app-record',
  val: string,
}
export interface EffectApp {
  tag: 'app',
  val: App,
}
export interface EffectDescribed {
  tag: 'described',
  val: string,
}
export interface EffectChecked {
  tag: 'checked',
}
export interface EffectAccepted {
  tag: 'accepted',
  val: Accepted,
}
export interface EffectRemovable {
  tag: 'removable',
}

export class Instance implements Disposable {
  /**
   * Identifies the resource to the type checker. This member does not exist at runtime.
   */
  readonly $brand: 'topsi:pkgm/pkgm@1#instance';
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
