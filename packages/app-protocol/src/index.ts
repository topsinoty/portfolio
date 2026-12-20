import { z } from "zod";

const base = z.strictObject({
  v: z.literal(1),
  id: z.string().min(1).max(128).optional(),
});

const callParameters = z.record(z.string(), z.unknown());

const messageSchema = z.discriminatedUnion("type", [
  base.extend({ type: z.literal("ready") }),
  base.extend({
    type: z.literal("write"),
    stream: z.enum(["stdout", "stderr"]),
    text: z.string().max(16_000),
  }),
  base.extend({
    type: z.literal("open"),
    interface: z.string().min(1).max(128),
    reason: z.string().max(1024),
  }),
  base.extend({
    type: z.literal("call"),
    handle: z.number().int().nonnegative(),
    method: z.string().min(1).max(128),
    params: callParameters,
  }),
  base.extend({
    type: z.literal("close"),
    handle: z.number().int().nonnegative(),
  }),
  base.extend({
    type: z.literal("exit"),
    code: z.number().int().min(-255).max(255),
  }),
]);

export type AppMessage = z.infer<typeof messageSchema>;

export function encodeMessage(message: AppMessage): string {
  return JSON.stringify(message);
}

export function decodeMessage(input: string): AppMessage {
  if (input.length > 16_000) {
    throw new Error("MESSAGE_TOO_LARGE");
  }

  let value: unknown;

  try {
    value = JSON.parse(input);
  } catch {
    throw new Error("INVALID_MESSAGE");
  }

  const parsed = messageSchema.safeParse(value);

  if (!parsed.success) {
    throw new Error("INVALID_MESSAGE");
  }

  return parsed.data;
}
