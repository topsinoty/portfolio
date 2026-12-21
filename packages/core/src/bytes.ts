import type { Fingerprint } from "./types.ts";
import { canonicalize, core } from "./native.ts";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export function encode(value: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(value);
}

export function decode(value: Uint8Array): string {
  return decoder.decode(value);
}

export function canonicalBytes(value: unknown): Uint8Array<ArrayBuffer> {
  return encode(canonicalize(value));
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function sha256(value: Uint8Array): Promise<string> {
  const bytes = new Uint8Array(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);

  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function fingerprint(value: Uint8Array): Promise<Fingerprint> {
  return {
    size: value.byteLength,
    sha256: await sha256(value),
  };
}

export async function checked(
  value: Uint8Array,
  expected: Fingerprint,
): Promise<Uint8Array<ArrayBuffer>> {
  const effect = core({
    type: "checkFingerprint",
    actualHash: await sha256(value),
    expectedHash: expected.sha256,
    actualSize: value.byteLength,
    expectedSize: expected.size,
  });

  if (effect.type === "failed") {
    throw new Error(effect.error);
  }

  if (effect.type !== "flag" || !effect.value) {
    throw new Error("CORE_NO_FINGERPRINT_RESULT");
  }

  return new Uint8Array(value);
}

export async function readLimited(
  response: Response,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.ok) {
    throw new Error(`HTTP ${String(response.status)}`);
  }

  const initial = core({
    type: "checkLimit",
    current: 0,
    chunk: 0,
    maximum: limit,
  });

  if (initial.type === "failed") {
    throw initial.error === "INVALID_LIMIT"
      ? new RangeError(initial.error)
      : new Error(initial.error);
  }

  if (initial.type !== "size") {
    throw new Error("CORE_NO_LIMIT_RESULT");
  }

  if (!response.body) {
    return new Uint8Array();
  }

  let size = 0;
  const chunks: Array<Uint8Array> = [];

  for await (const chunk of response.body) {
    const checkedSize = core({
      type: "checkLimit",
      current: size,
      chunk: chunk.byteLength,
      maximum: limit,
    });

    if (checkedSize.type === "failed") {
      throw new Error(checkedSize.error);
    }

    if (checkedSize.type !== "size") {
      throw new Error("CORE_NO_LIMIT_RESULT");
    }

    size = checkedSize.value;
    chunks.push(chunk);
  }

  const bytes = new Uint8Array(size);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  return bytes;
}

export async function readChecked(
  response: Response,
  expected: Fingerprint,
): Promise<Uint8Array<ArrayBuffer>> {
  const bytes = await readLimited(response, expected.size);

  return checked(bytes, expected);
}
