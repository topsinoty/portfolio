import { create } from "@packages/core/build/index.js";

export type Files = ReadonlyMap<string, Uint8Array>;
export type Fingerprint = Readonly<{ size: number; sha256: string }>;
export type Cancel = () => void;
export type Method = (...parameters: Array<never>) => unknown;
export type API<T> = { [K in keyof T]: Method };
export type Link<Remote extends API<Remote>> = Readonly<{
  signal: AbortSignal;
  call<K extends keyof Remote & string>(method: K, ...parameters: Parameters<Remote[K]>): Promise<Awaited<ReturnType<Remote[K]>>>;
  send<K extends keyof Remote & string>(method: K, ...parameters: Parameters<Remote[K]>): void;
  expose<T extends API<T>>(handlers: T): void;
  close(): void;
}>;
export type Observed<State> = Readonly<{ state(): State; subscribe(listener: () => void): () => void }>;

const core = create({});

function one(message: Parameters<typeof core.step>[0]) {
  const [effect] = core.step(message);
  if (!effect) throw new Error("CORE_NO_EFFECT");
  return effect;
}

function pathOf(message: Parameters<typeof core.step>[0]) {
  const effect = one(message);
  if (effect.type !== "path") throw new Error("CORE_NO_PATH");
  return effect.value;
}

function flagOf(message: Parameters<typeof core.step>[0]) {
  const effect = one(message);
  if (effect.type !== "flag") throw new Error("CORE_NO_FLAG");
  return effect.value;
}

function comparedOf(message: Parameters<typeof core.step>[0]) {
  const effect = one(message);
  if (effect.type !== "compared") throw new Error("CORE_NO_COMPARE");
  return effect.value;
}

const text = new TextEncoder();
const reader = new TextDecoder();

export function encode(value: string): Uint8Array<ArrayBuffer> { return text.encode(value); }
export function decode(value: Uint8Array): string { return reader.decode(value); }
export function messageOf(error: unknown): string { return error instanceof Error ? error.message : String(error); }
export function asBytes(value: ArrayBuffer | Uint8Array): Uint8Array { return value instanceof Uint8Array ? value : new Uint8Array(value); }
export function toBytes(value: ArrayBuffer | Uint8Array): Uint8Array<ArrayBuffer> {
  if (value instanceof Uint8Array) return new Uint8Array(value.buffer as ArrayBuffer, value.byteOffset, value.byteLength);
  return new Uint8Array(value);
}
export async function sequence<T>(items: Iterable<T>, run: (item: T) => Promise<void>): Promise<void> {
  for (const item of items) await run(item);
}
export function listeners<T extends ReadonlyArray<unknown>>() {
  const set = new Set<(...values: T) => void>();
  return {
    add: (listener: (...values: T) => void) => { set.add(listener); return () => { set.delete(listener); }; },
    emit: (...values: T) => { for (const listener of set) listener(...values); },
    clear() { set.clear(); },
    hasListeners: () => set.size > 0,
  };
}
export function compareNames(left: string, right: string): number { return comparedOf({ type: "compareNames", left, right }); }
export function comparePaths(left: string, right: string): number { return comparedOf({ type: "comparePaths", left, right }); }
export function normalize(input: string, cwd = "/"): string { return pathOf({ type: "normalize", input, cwd }); }
export function isFilePath(value: string): boolean { return flagOf({ type: "isFilePath", path: value }); }
export function expandHome(value: string, home: string): string { return pathOf({ type: "expandHome", path: value, home }); }
export function parentOf(value: string): string { return pathOf({ type: "parentOf", path: value }); }
export function nameOf(value: string): string { return pathOf({ type: "nameOf", path: value }); }
export function isWithin(value: string, root: string): boolean { return flagOf({ type: "isWithin", path: value, root }); }
export async function sha256(value: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export async function fingerprint(value: Uint8Array): Promise<Fingerprint> { return { size: value.byteLength, sha256: await sha256(value) }; }
export function canonicalBytes(value: unknown): Uint8Array<ArrayBuffer> {
  const effect = one({ type: "canonicalize", value: JSON.stringify(value) });
  if (effect.type !== "canonicalized") throw new Error("CORE_NO_CANONICAL_JSON");
  return encode(effect.value);
}
export async function checked(bytes: Uint8Array, expected: Fingerprint): Promise<Uint8Array<ArrayBuffer>> {
  const actual = await fingerprint(bytes);
  if (actual.size !== expected.size || actual.sha256 !== expected.sha256) throw new Error("SHA_MISMATCH");
  return new Uint8Array(bytes);
}
export async function readChecked(response: Response, expected: Fingerprint): Promise<Uint8Array> {
  if (!response.ok) throw new Error(`PACKAGE_FETCH_FAILED: ${String(response.status)}`);
  const value = new Uint8Array(await response.arrayBuffer());
  return checked(value, expected);
}
