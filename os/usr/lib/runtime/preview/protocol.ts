import type { PreviewAddress } from "~/usr/lib/runtime/preview/types";
import { create, type Effect, type Message } from "@packages/preview";
import { answer, ask, type Tag } from "~/usr/lib/runtime/package";

function preview<Key extends Tag<Effect>>(message: Message, tag: Key) {
  return ask(create({}), message, tag);
}

export function previewBase(session: string, generation: number) {
  return preview(
    {
      base: {
        session,
        generation,
      },
    },
    "base",
  ).path;
}

export function parseAddress(pathname: string): PreviewAddress | undefined {
  const effects = create({}).step({ address: { pathname } });

  return effects.includes("missing") ? undefined : answer(effects, "address");
}

export function previewHeaders(site: string): Record<string, string> {
  return preview({ headers: { site } }, "headers").headers;
}

export function previewHost(site: string, pathname: string) {
  return preview(
    {
      host: {
        site,
        pathname,
      },
    },
    "host",
  );
}

export function previewLinkPolicy(): Array<string> {
  return preview("linkPolicy", "linkPolicy").remove_attributes;
}
