import type { Node } from "./types.ts";
import { parse, serialize } from "parse5";
import { previewLinkPolicy } from "./protocol.ts";

function clean(node: Node, leaving: ReadonlySet<string>) {
  if ("attrs" in node) {
    node.attrs = node.attrs.filter((attribute) => !leaving.has(attribute.name));
  }

  if ("content" in node) {
    clean(node.content, leaving);
  }

  if ("childNodes" in node) {
    for (const child of node.childNodes) {
      clean(child, leaving);
    }
  }
}

export function keepInside(html: string) {
  const tree = parse(html);
  const leaving = new Set(previewLinkPolicy());

  clean(tree, leaving);

  return serialize(tree);
}
