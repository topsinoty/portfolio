// world root:component/root
export type * as TopsiCoreTypes100 from './interfaces/topsi-core-types.js'; // import topsi:core/types@1.0.0
export * as editor from './interfaces/exports/topsi-editor-editor.js'; // export topsi:editor/editor@1.0.0
/** Permanently stop this instance and dispose guest-owned host resources. */
export const _util: { stop(): void; whenIdle(): Promise<void>;  /** Test whether a value is a declared WIT result error from this instance. */
isComponentError(value: unknown): value is Error & { readonly payload: unknown }; };
