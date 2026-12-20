import { parse, serialize, type DefaultTreeAdapterMap } from "parse5";

type Node = DefaultTreeAdapterMap["node"];

const leaving = new Set(["target", "formtarget"]);

function clean(node: Node) {
  if ("attrs" in node) {
    node.attrs = node.attrs.filter((attribute) => !leaving.has(attribute.name));
  }

  if ("content" in node) {
    clean(node.content);
  }

  if ("childNodes" in node) {
    for (const child of node.childNodes) {
      clean(child);
    }
  }
}

export function keepInside(html: string) {
  const tree = parse(html);

  clean(tree);

  return serialize(tree);
}
