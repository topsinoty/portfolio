// world root:component/root
export type * as TopsiCoreTypes100 from './interfaces/topsi-core-types.js'; // import topsi:core/types@1.0.0
export * as os from './interfaces/exports/topsi-os-os.js'; // export topsi:os/os@1.0.0
export * as files from './interfaces/exports/topsi-os-files.js'; // export topsi:os/files@1.0.0
/** Permanently stop this instance and dispose guest-owned host resources. */
export const _util: { stop(): void; whenIdle(): Promise<void>;  /** Test whether a value is a declared WIT result error from this instance. */
isComponentError(value: unknown): value is Error & { readonly payload: unknown }; };
