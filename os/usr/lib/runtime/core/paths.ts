import { core } from "~/usr/lib/runtime/core/native";

export function comparePaths(left: string, right: string): number {
  return core(
    {
      comparePaths: {
        left,
        right,
      },
    },
    "compared",
  ).value;
}

export function compareNames(left: string, right: string): number {
  return core(
    {
      compareNames: {
        left,
        right,
      },
    },
    "compared",
  ).value;
}

export function normalize(input: string, cwd?: string): string {
  return core(
    {
      normalize: {
        input,
        ...(cwd !== undefined && { cwd }),
      },
    },
    "path",
  ).value;
}

export function isFilePath(path: string): boolean {
  return core({ isFilePath: { path } }, "flag").value;
}

export function expandHome(path: string, home: string): string {
  return core(
    {
      expandHome: {
        path,
        home,
      },
    },
    "path",
  ).value;
}

export function parentOf(path: string): string {
  return core({ parentOf: { path } }, "path").value;
}

export function nameOf(path: string): string {
  return core({ nameOf: { path } }, "path").value;
}

export function isWithin(path: string, root: string): boolean {
  return core(
    {
      isWithin: {
        path,
        root,
      },
    },
    "flag",
  ).value;
}

export function contentType(path: string): string {
  return core({ contentType: { path } }, "path").value;
}
