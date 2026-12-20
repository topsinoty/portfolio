import { controlKey, cursorKeys, rubout, escapeCode } from "../../foundation/src/index.ts";

export interface KeyInput {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly altKey: boolean;
  readonly metaKey: boolean;
}

const named = new Map([
  ["Enter", "\r"],
  ["Backspace", rubout],
  ["Tab", "\t"],
  ["Escape", escapeCode],
  ["ArrowUp", cursorKeys.up],
  ["ArrowDown", cursorKeys.down],
  ["ArrowRight", cursorKeys.right],
  ["ArrowLeft", cursorKeys.left],
  ["Home", cursorKeys.home],
  ["End", cursorKeys.end],
  ["Delete", cursorKeys.forwardDelete],
]);

export type KeyAction =
  | { readonly kind: "data"; readonly data: string }
  | { readonly kind: "interrupt" }
  | { readonly kind: "ignore" };

const ignore: KeyAction = { kind: "ignore" };

function data(value: string): KeyAction {
  return {
    kind: "data",
    data: value,
  };
}

function withControl(key: string, hasSelection: boolean): KeyAction {
  const lower = key.toLowerCase();

  if (lower === "c") {
    return hasSelection ? ignore : { kind: "interrupt" };
  }

  const isLetter = lower.length === 1 && lower >= "a" && lower <= "z";

  return isLetter && lower !== "v" ? data(controlKey(lower)) : ignore;
}

export function keyAction(event: KeyInput, hasSelection: boolean): KeyAction {
  const { key, ctrlKey, altKey, metaKey } = event;

  if (metaKey || altKey) {
    return ignore;
  }

  if (ctrlKey) {
    return withControl(key, hasSelection);
  }

  const value =
    named.get(key) ?? (String.fromCodePoint(key.codePointAt(0) ?? 0) === key ? key : undefined);

  return value === undefined ? ignore : data(value);
}
