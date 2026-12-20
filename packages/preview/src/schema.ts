import * as z from "zod/mini";

export const sessionSchema = z.uuid();

export const generationSchema = z.int().check(z.positive());

export const entrySchema = z.tuple([z.string(), z.instanceof(Uint8Array)]);

export const deliverySchema = z.object({
  type: z.literal("deliver"),
  session: sessionSchema,
  generation: generationSchema,
  files: z.array(entrySchema),
});

export const discardSchema = z.object({
  type: z.literal("discard"),
  session: sessionSchema,
});

export const requestSchema = z.union([deliverySchema, discardSchema]);

export const replySchema = z.union([
  z.object({
    type: z.literal("stored"),
    generation: generationSchema,
  }),
  z.object({
    type: z.literal("refused"),
    reason: z.string(),
  }),
  z.object({ type: z.literal("discarded") }),
]);

export const helloSchema = z.object({ type: z.literal("ready") });

export const sessionState = z.object({
  generation: z.int(),
  seen: z.number(),
});

export const sessionsSchema = z.array(z.tuple([z.string(), sessionState]));
