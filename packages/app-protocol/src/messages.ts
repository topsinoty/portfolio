import {
  version,
  identifier,
  handle,
  name,
  reason,
  stream,
  exitCode,
  parameters,
  anything,
  words,
  environment,
  size,
} from "./schema.ts";
import type { AppMessage, SystemMessage } from "./types.ts";
import * as z from "zod/mini";

export const messageLimit = 16_000;
export const argumentLimit = 8000;
const text = z.string().check(z.maxLength(messageLimit));

function shape<K extends string, T extends z.core.$ZodLooseShape>(type: K, fields: T) {
  return z.strictObject({
    v: version,
    id: identifier,
    type: z.literal(type),
    ...fields,
  });
}

export const appSchema = z.discriminatedUnion("type", [
  shape("ready", {}),
  shape("write", {
    stream,
    text,
  }),
  shape("open", {
    interface: name,
    reason,
  }),
  shape("call", {
    handle,
    method: name,
    params: parameters,
  }),
  shape("close", { handle }),
  shape("exit", { code: exitCode }),
]);

export const systemSchema = z.discriminatedUnion("type", [
  shape("init", {
    instance: name,
    args: words,
    env: environment,
    size,
  }),
  shape("stdin", { text }),
  shape("result", {
    value: anything,
    error: z.optional(name),
  }),
  shape("event", {
    handle,
    event: name,
    data: z.unknown(),
  }),
  shape("revoked", { handle }),
  shape("stop", { reason }),
]);

function decodeWith<T>(input: string, schema: z.ZodMiniType<T>): T {
  if (input.length > messageLimit) {
    throw new Error("MESSAGE_TOO_LARGE");
  }

  let value: unknown;

  try {
    value = JSON.parse(input);
  } catch {
    throw new Error("INVALID_MESSAGE");
  }

  const parsed = schema.safeParse(value);

  if (!parsed.success) {
    throw new Error("INVALID_MESSAGE");
  }

  return parsed.data;
}

export function encodeMessage(message: AppMessage | SystemMessage): string {
  const encoded = JSON.stringify(message);

  if (encoded.length > messageLimit) {
    throw new Error("MESSAGE_TOO_LARGE");
  }

  return encoded;
}

export function decodeMessage(input: string): AppMessage {
  return decodeWith(input, appSchema);
}

export function decodeSystemMessage(input: string): SystemMessage {
  return decodeWith(input, systemSchema);
}

export function hasRoomFor(values: ReadonlyArray<string>) {
  return JSON.stringify(values).length <= argumentLimit;
}
