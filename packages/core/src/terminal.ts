import { core } from "./native.ts";

const effect = core({ type: "terminal" });

if (effect.type !== "terminalConstants") {
  throw new Error("CORE_NO_TERMINAL");
}

export const { escapeCode, csi, rubout, backspaceKey, cursorKeys } = effect.value;

export function controlKey(letter: string): string {
  const result = core({
    type: "controlKey",
    letter,
  });

  if (result.type !== "path") {
    throw new Error("CORE_NO_CONTROL_KEY");
  }

  return result.value;
}

export function isDigits(value: string): boolean {
  const result = core({
    type: "isDigits",
    value,
  });

  if (result.type !== "flag") {
    throw new Error("CORE_NO_DIGIT_RESULT");
  }

  return result.value;
}
