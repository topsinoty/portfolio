import { core } from "~/lib/runtime/core/native";

export function comparePaths(left: string, right: string): number {
  return core(
    {
      tag: "compare-paths",
      val: {
        left,
        right,
      },
    },
    "compared",
  ).val;
}

export function compareNames(left: string, right: string): number {
  return core(
    {
      tag: "compare-names",
      val: {
        left,
        right,
      },
    },
    "compared",
  ).val;
}

export function normalize(input: string, cwd?: string): string {
  return core(
    {
      tag: "normalize",
      val: {
        input,
        ...(cwd !== undefined && { cwd }),
      },
    },
    "path",
  ).val;
}

export function isFilePath(path: string): boolean {
  return core(
    {
      tag: "is-file-path",
      val: path,
    },
    "flag",
  ).val;
}

export function expandHome(path: string, home: string): string {
  return core(
    {
      tag: "expand-home",
      val: {
        path,
        home,
      },
    },
    "path",
  ).val;
}

export function parentOf(path: string): string {
  return core(
    {
      tag: "parent-of",
      val: path,
    },
    "path",
  ).val;
}

export function nameOf(path: string): string {
  return core(
    {
      tag: "name-of",
      val: path,
    },
    "path",
  ).val;
}

export function isWithin(path: string, root: string): boolean {
  return core(
    {
      tag: "is-within",
      val: {
        path,
        root,
      },
    },
    "flag",
  ).val;
}

export function contentType(path: string): string {
  return core(
    {
      tag: "content-type",
      val: path,
    },
    "path",
  ).val;
}
