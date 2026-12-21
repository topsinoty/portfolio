import { core } from "./native.ts";

function path(message: Parameters<typeof core>[0]): string {
  const effect = core(message);

  if (effect.type === "failed") {
    throw new Error(effect.error);
  }

  if (effect.type !== "path") {
    throw new Error("CORE_NO_PATH");
  }

  return effect.value;
}

export function comparePaths(left: string, right: string): number {
  const effect = core({
    type: "comparePaths",
    left,
    right,
  });

  if (effect.type !== "compared") {
    throw new Error("CORE_NO_COMPARISON");
  }

  return effect.value;
}

export function compareNames(left: string, right: string): number {
  const effect = core({
    type: "compareNames",
    left,
    right,
  });

  if (effect.type !== "compared") {
    throw new Error("CORE_NO_COMPARISON");
  }

  return effect.value;
}

export function normalize(input: string, cwd = "/"): string {
  return path({
    type: "normalize",
    input,
    cwd,
  });
}

export function isFilePath(value: string): boolean {
  const effect = core({
    type: "isFilePath",
    path: value,
  });

  if (effect.type !== "flag") {
    throw new Error("CORE_NO_PATH_RESULT");
  }

  return effect.value;
}

export function expandHome(value: string, home: string): string {
  return path({
    type: "expandHome",
    path: value,
    home,
  });
}

export function parentOf(value: string): string {
  return path({
    type: "parentOf",
    path: value,
  });
}

export function nameOf(value: string): string {
  return path({
    type: "nameOf",
    path: value,
  });
}

export function isWithin(value: string, root: string): boolean {
  const effect = core({
    type: "isWithin",
    path: value,
    root,
  });

  if (effect.type !== "flag") {
    throw new Error("CORE_NO_PATH_RESULT");
  }

  return effect.value;
}
