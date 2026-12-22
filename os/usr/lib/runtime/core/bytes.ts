import type { Fingerprint } from "~/usr/lib/runtime/core/types";
import { core } from "~/usr/lib/runtime/core/native";

const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export function encode(value: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(value);
}

export function decode(value: Uint8Array): string {
  return decoder.decode(value);
}

export function canonicalBytes(value: unknown): Uint8Array<ArrayBuffer> {
  return encode(core({ canonicalize: { value: JSON.stringify(value) } }, "canonicalized").value);
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function sha256(value: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new Uint8Array(value));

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
  core(
    {
      checkFingerprint: {
        actualHash: await sha256(value),
        expectedHash: expected.sha256,
        actualSize: value.byteLength,
        expectedSize: expected.size,
      },
    },
    "flag",
  );

  return new Uint8Array(value);
}

function grown(current: number, chunk: number, maximum: number): number {
  return core(
    {
      checkLimit: {
        current,
        chunk,
        maximum,
      },
    },
    "size",
  ).value;
}

export async function readLimited(
  response: Response,
  limit: number,
): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.ok) {
    throw new Error(`HTTP ${String(response.status)}`);
  }

  grown(0, 0, limit);

  if (!response.body) {
    return new Uint8Array();
  }

  let size = 0;
  const chunks: Array<Uint8Array> = [];

  for await (const chunk of response.body) {
    size = grown(size, chunk.byteLength, limit);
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
  return checked(await readLimited(response, expected.size), expected);
}
