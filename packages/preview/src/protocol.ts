import { sessionSchema, generationSchema } from "./schema.ts";
import type { PreviewAddress } from "./types.ts";
import { isFilePath } from "../../core/src/index.ts";

export const idleLimit = 30 * 60 * 1000;
export const maximumBytes = 64 * 1024 * 1024;

export function previewBase(session: string, generation: number) {
  return `/s/${session}/${String(generation)}/`;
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
