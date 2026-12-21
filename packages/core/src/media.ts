import { core } from "./native.ts";

export const plainText = contentType("txt");

export function contentType(path: string): string {
  const effect = core({
    type: "contentType",
    path,
  });

  if (effect.type !== "path") {
    throw new Error("CORE_NO_CONTENT_TYPE");
  }

  return effect.value;
}
