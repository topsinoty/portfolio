/** @module Interface topsi:pkgm/pkgm@1.0.0 **/
export type Access = import('../topsi-core-types.js').Access;
export interface DefinitionMethod {
  params?: Array<[string, string]>,
  result?: string,
}
export interface Definition {
  name: string,
  version: string,
  access: Access,
  description: string,
  exports: Array<string>,
  methods: Array<[string, DefinitionMethod]>,
  events: Array<[string, string]>,
}
/**
 * # Variants
 * 
 * ## `"js-module"`
 * 
 * ## `"js"`
 * 
 * ## `"html"`
 * 
 * ## `"wasm"`
 * 
 * ## `"component"`
 */
export type PackageFormat = "js-module" | "js" | "html" | "wasm" | "component";
export interface Descriptor {
  id: string,
  version: string,
  format: PackageFormat,
  entry: string,
  provides: Array<string>,
  requires?: Array<string>,
  uses?: Array<string>,
  commands?: Array<string>,
  memory?: string,
  read?: Array<string>,
  write?: Array<string>,
}
export interface CatalogEntry {
  id: string,
  version: string,
  format: PackageFormat,
  entry: string,
  provides: Array<string>,
  requires?: Array<string>,
  uses?: Array<string>,
  commands?: Array<string>,
  memory?: string,
  read?: Array<string>,
  write?: Array<string>,
  url: string,
  size: number,
  sha256: string,
}
export interface Release {
  id: string,
  version: string,
  url: string,
  size: number,
  sha256: string,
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
 * ## `"release"`
 * 
 * ## `"packages"`
 * 
 * ## `"lock"`
 * 
 * ## `"definition"`
 */
export type MetadataKind = "descriptor" | "catalog-entry" | "release" | "packages" | "lock" | "definition";
export type Metadata = MetadataDescriptor | MetadataCatalogEntry | MetadataRelease | MetadataPackages | MetadataLock | MetadataDefinition;
export interface MetadataDescriptor {
  tag: 'descriptor',
  val: Descriptor,
}
export interface MetadataCatalogEntry {
  tag: 'catalog-entry',
  val: CatalogEntry,
}
export interface MetadataRelease {
  tag: 'release',
  val: Release,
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
export interface CheckImports {
  declared: Array<string>,
  actual: Array<string>,
}
export interface SourceAddress {
  source: Source,
  pinned?: string,
}
export interface AcceptRelease {
  id: string,
  source: Source,
  record: string,
}
export interface Catalog {
  release: Release,
  descriptor: Descriptor,
}
export type Message = MessageResolve | MessageParse | MessageVerifyLock | MessagePackageKey | MessageLink | MessageModulePlan | MessageCheckImports | MessageSourceAddress | MessageAcceptRelease | MessageCatalog | MessagePack | MessageUnpack;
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
export interface MessageCheckImports {
  tag: 'check-imports',
  val: CheckImports,
}
export interface MessageSourceAddress {
  tag: 'source-address',
  val: SourceAddress,
}
export interface MessageAcceptRelease {
  tag: 'accept-release',
  val: AcceptRelease,
}
export interface MessageCatalog {
  tag: 'catalog',
  val: Catalog,
}
export interface MessagePack {
  tag: 'pack',
  val: Array<[string, Uint8Array]>,
}
export interface MessageUnpack {
  tag: 'unpack',
  val: Uint8Array,
}
export type Effect = EffectResolved | EffectParsed | EffectPackageKey | EffectLinked | EffectFailed | EffectModulePlan | EffectImportsAllowed | EffectSourceAddress | EffectPacked | EffectUnpacked;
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
export interface EffectImportsAllowed {
  tag: 'imports-allowed',
  val: boolean,
}
export interface EffectSourceAddress {
  tag: 'source-address',
  val: string | undefined,
}
export interface EffectPacked {
  tag: 'packed',
  val: Uint8Array,
}
export interface EffectUnpacked {
  tag: 'unpacked',
  val: Array<[string, Uint8Array]>,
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
