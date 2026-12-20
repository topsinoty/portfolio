// Compile-only checks for the project's ambient reset. Each boundary must narrow unknown.
type IsUnknown<T> = unknown extends T ? (0 extends 1 & T ? false : true) : false;
type RequiredCheck<T extends true> = T;
export function untrustedInputs(response: Response, storage: Storage) {
  return { parsed: JSON.parse('{}'), fetched: response.json(), saved: storage['untrusted'] };
}
type Inputs = ReturnType<typeof untrustedInputs>;
export type CheckParser = RequiredCheck<IsUnknown<Inputs['parsed']>>;
export type CheckFetch = RequiredCheck<IsUnknown<Awaited<Inputs['fetched']>>>;
export type CheckStorage = RequiredCheck<IsUnknown<Inputs['saved']>>;
