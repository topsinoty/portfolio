import * as z from "zod/mini";
import { isFilePath } from "../../foundation/src/index.ts";

export const idleLimit = 30 * 60 * 1000;
export const maximumBytes = 64 * 1024 * 1024;

const sessionSchema = z.uuid();
const generationSchema = z.int().check(z.positive());

const entrySchema = z.tuple([z.string(), z.instanceof(Uint8Array)]);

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

export type Delivery = z.infer<typeof deliverySchema>;
export type PreviewRequest = z.infer<typeof requestSchema>;
export type Reply = z.infer<typeof replySchema>;

export function previewBase(session: string, generation: number) {
  return `/s/${session}/${String(generation)}/`;
}

export interface PreviewAddress {
  readonly session: string;
  readonly generation: number;
  readonly path: string;
}

export function parseAddress(pathname: string): PreviewAddress | undefined {
  const [empty, prefix, session = "", generation = "", ...rest] = pathname.split("/");
  const path = `/${rest.join("/")}`;
  const file = path.endsWith("/") ? `${path}index.html` : path;
  const number = Number(generation);

  const isShaped = empty === "" && prefix === "s" && isFilePath(file);

  const isNamed =
    sessionSchema.safeParse(session).success && generationSchema.safeParse(number).success;

  const isValid = isShaped && isNamed;

  return isValid
    ? {
        session,
        generation: number,
        path: file,
      }
    : undefined;
}

export function previewHeaders(site: string): Record<string, string> {
  return {
    "Content-Security-Policy": [
      "default-src 'none'",
      "style-src 'self'",
      "img-src 'self' data:",
      "font-src 'self'",
      "base-uri 'none'",
      "form-action 'none'",
      `frame-ancestors ${site}`,
    ].join("; "),
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "no-store",
  };
}
