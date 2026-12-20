export const plainText = "text/plain; charset=utf-8";

const textTypes = ["ts", "toml", "md", "liquid", "txt"].map((extension): [string, string] => [
  extension,
  plainText,
]);

const types = new Map<string, string>([
  ["html", "text/html; charset=utf-8"],
  ["css", "text/css; charset=utf-8"],
  ["js", "text/javascript; charset=utf-8"],
  ["json", "application/json"],
  ["svg", "image/svg+xml"],
  ["png", "image/png"],
  ["woff2", "font/woff2"],
  ["xml", "application/xml"],
  ...textTypes,
]);

export function contentType(path: string) {
  return types.get(path.slice(path.lastIndexOf(".") + 1)) ?? "application/octet-stream";
}
