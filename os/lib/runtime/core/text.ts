const encoder = new TextEncoder();
const decoder = new TextDecoder("utf-8", { fatal: true });

export function encode(value: string): Uint8Array<ArrayBuffer> {
  return encoder.encode(value);
}

export function decode(value: Uint8Array): string {
  return decoder.decode(value);
}

export function fileOf<Bytes extends Uint8Array>(
  files: ReadonlyMap<string, Bytes>,
  path: string,
): Bytes {
  const bytes = files.get(path);

  if (!bytes) {
    throw new Error(`MISSING_FILE: ${path}`);
  }

  return bytes;
}
