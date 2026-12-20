import { encode } from "./bytes.ts";

export function comparePaths(left: string, right: string): number {
  const a = encode(left);
  const b = encode(right);
  const length = Math.min(a.byteLength, b.byteLength);

  for (let index = 0; index < length; index += 1) {
    const difference = (a[index] ?? 0) - (b[index] ?? 0);

    if (difference !== 0) {
      return difference;
    }
  }

  return a.byteLength - b.byteLength;
}

const invalidCharacters = "\\\u{7F}";

function isSafePath(path: string): boolean {
  if (!path.isWellFormed() || path.length > 4096) {
    return false;
  }

  for (const character of path) {
    if (character < " " || invalidCharacters.includes(character)) {
      return false;
    }
  }

  return true;
}

export function normalize(input: string, cwd = "/"): string {
  const path = input.startsWith("/") ? input : `${cwd}/${input}`;

  if (!input || !path.startsWith("/") || !isSafePath(path)) {
    throw new Error("INVALID_PATH");
  }

  const entries: Array<string> = [];

  const parts = path.split("/").filter((part) => part && part !== ".");

  for (const part of parts) {
    if (part === "..") {
      if (!entries.pop()) {
        throw new Error("INVALID_PATH");
      }
    } else {
      entries.push(part);
    }
  }

  return `/${entries.join("/")}`;
}

export function isFilePath(path: string): boolean {
  return (
    path.startsWith("/") &&
    isSafePath(path) &&
    ["%", "?", "#"].every((character) => !path.includes(character)) &&
    path
      .slice(1)
      .split("/")
      .every((part) => !["", ".", ".."].includes(part))
  );
}

export function expandHome(path: string, home: string): string {
  return path === "~" || path.startsWith("~/") ? home + path.slice(1) : path;
}

export function parentOf(path: string): string {
  return path.slice(0, path.lastIndexOf("/")) || "/";
}

export function nameOf(path: string): string {
  return path.slice(path.lastIndexOf("/") + 1);
}

export function isWithin(path: string, root: string): boolean {
  return root === "/" || path === root || path.startsWith(`${root}/`);
}
