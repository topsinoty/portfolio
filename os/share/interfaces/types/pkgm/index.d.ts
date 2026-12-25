// world root:component/root
export * as pkgm from './interfaces/exports/topsi-pkgm-pkgm.js'; // export topsi:pkgm/pkgm@1.0.0
/** Permanently stop this instance and dispose guest-owned host resources. */
export const _util: { stop(): void; whenIdle(): Promise<void>;  /** Test whether a value is a declared WIT result error from this instance. */
isComponentError(value: unknown): value is Error & { readonly payload: unknown }; };
