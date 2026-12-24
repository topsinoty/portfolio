import { core } from "~/lib/runtime/core/native";
import { encode } from "~/lib/runtime/core/text";

export function canonicalBytes(value: unknown): Uint8Array<ArrayBuffer> {
  return encode(
    core(
      {
        tag: "canonicalize",
        val: JSON.stringify(value),
      },
      "canonicalized",
    ).val,
  );
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export async function readResponse(response: Response): Promise<Uint8Array<ArrayBuffer>> {
  if (!response.ok) {
    throw new Error(`HTTP ${String(response.status)}`);
  }

  return new Uint8Array(await response.arrayBuffer());
}
