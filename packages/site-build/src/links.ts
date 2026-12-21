import { isFilePath } from "@packages/core";

export function siteUrl(value: string, base: string): string {
  if (value.startsWith("#")) {
    return value;
  }

  const url = new URL(value, "https://site.invalid");

  const isLocal = value.startsWith("/") && !value.startsWith("//") && !value.includes("\\");

  if (
    !isLocal ||
    url.origin !== "https://site.invalid" ||
    url.pathname !== value.split("#", 1)[0]?.split("?", 1)[0]
  ) {
    throw new Error(`Invalid internal URL: ${value}`);
  }

  if (
    url.pathname !== "/" &&
    !isFilePath(url.pathname.endsWith("/") ? url.pathname.slice(0, -1) : url.pathname)
  ) {
    throw new Error(`Invalid path: ${value}`);
  }

  return base + value.slice(1);
}

export function isExternalLink(value: string): boolean {
  if (!URL.canParse(value) || value.trim() !== value) {
    return false;
  }

  const url = new URL(value);

  return (
    (url.protocol === "https:" || url.protocol === "mailto:") && !url.username && !url.password
  );
}
