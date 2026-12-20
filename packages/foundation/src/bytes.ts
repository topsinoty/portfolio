import { canonicalize } from 'json-canonicalize';

export type Files = ReadonlyMap<string, Uint8Array>;
export interface Fingerprint {
  readonly size: number;
  readonly sha256: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });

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
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
export async function fingerprint(value: Uint8Array): Promise<Fingerprint> {
  return { size: value.byteLength, sha256: await sha256(value) };
}
export async function checked(
  value: Uint8Array,
  expected: Fingerprint,
): Promise<Uint8Array<ArrayBuffer>> {
  if (value.byteLength !== expected.size) {
    throw new Error('SIZE_MISMATCH');
  }
  const copy = new Uint8Array(value);
  if ((await sha256(copy)) !== expected.sha256) {
    throw new Error('HASH_MISMATCH');
  }
  return copy;
}

export async function readLimited(
  response: Response,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.ok) {
    throw new Error(`HTTP ${String(response.status)}`);
  }
  if (!Number.isSafeInteger(limit) || limit < 0) {
    throw new RangeError('INVALID_LIMIT');
  }
  const reader = response.body?.getReader();
  if (!reader) {
    return new Uint8Array();
  }
  let size = 0;
  const chunks: Uint8Array[] = [];
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) {
        break;
      }
      size += chunk.value.byteLength;
      if (size > limit) {
        await reader.cancel();
        throw new Error('SIZE_LIMIT');
      }
      chunks.push(chunk.value);
    }
  } finally {
    reader.releaseLock();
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
