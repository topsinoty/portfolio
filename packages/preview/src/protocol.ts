import type { PreviewAddress } from "./types.ts";
import { create, type Effect } from "../build/index.js";

export function previewBase(session: string, generation: number) {
  const effects: Array<Effect> = create({}).step({
    base: {
      session,
      generation,
    },
  });

  const result = effects.find((effect) => typeof effect !== "string" && "base" in effect);

  if (!result || typeof result === "string" || !("base" in result)) {
    throw new Error("The preview address was not returned");
  }

  return result.base.path;
}

export function parseAddress(pathname: string): PreviewAddress | undefined {
  const effects: Array<Effect> = create({}).step({ address: { pathname } });
  const result = effects.find((effect) => typeof effect !== "string" && "address" in effect);

  return result && "address" in result ? result.address : undefined;
}

export function previewHeaders(site: string): Record<string, string> {
  const effects: Array<Effect> = create({}).step({ headers: { site } });
  const result = effects.find((effect) => typeof effect !== "string" && "headers" in effect);

  if (!result || typeof result === "string" || !("headers" in result)) {
    throw new Error("The preview headers were not returned");
  }

  return result.headers.headers;
}

export function previewHost(site: string, pathname: string) {
  const effects: Array<Effect> = create({}).step({
    host: {
      site,
      pathname,
    },
  });

  const result = effects.find((effect) => typeof effect !== "string" && "host" in effect);

  if (!result || typeof result === "string" || !("host" in result)) {
    throw new Error("The preview host response was not returned");
  }

  return result.host;
}

export function previewLinkPolicy(): Array<string> {
  const effects: Array<Effect> = create({}).step("linkPolicy");
  const result = effects.find((effect) => typeof effect !== "string" && "linkPolicy" in effect);

  if (!result || typeof result === "string" || !("linkPolicy" in result)) {
    throw new Error("The preview link policy was not returned");
  }

  return result.linkPolicy.remove_attributes;
}
