import type { PreviewAddress } from "./types.ts";
import { create, type Effect } from "../build/index.js";

export function previewBase(session: string, generation: number) {
  return `/s/${session}/${String(generation)}/`;
}

export function parseAddress(pathname: string): PreviewAddress | undefined {
  const effects: Array<Effect> = create({}).step({ address: { pathname } });
  const result = effects.find((effect) => typeof effect !== "string" && "address" in effect);

  return result && "address" in result ? result.address : undefined;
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
