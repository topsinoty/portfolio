import type { FileSystem } from "../../fs/src/index.ts";
import type { Kernel } from "../../kernel/src/index.ts";
import type { Binding } from "../../shell/src/index.ts";
import type { Editor, Problem } from "../../web-editor/src/index.ts";
import type { WindowManager, WindowsView } from "../../wm/src/index.ts";
import type { PreviewState } from "./preview.ts";
import type { PickerSettings, WmSettings } from "./settings.ts";

export const home = "/home/visitor";

export interface AppEntry {
  readonly name: string;
  readonly description: string;
}
export interface PageParts {
  readonly main: HTMLElement;
  readonly bar: HTMLElement;
  readonly tasks: HTMLElement;
}
export interface DesktopOptions {
  readonly kernel: Kernel;
  readonly fs: FileSystem;
  readonly release: string;
  readonly page: PageParts;
  readonly commands: () => ReadonlyArray<Binding>;
  readonly apps?: () => ReadonlyArray<AppEntry>;
  readonly launch?: (name: string) => void;
  readonly check?: (path: string) => Promise<ReadonlyArray<Problem>>;
  readonly exit: () => Promise<void>;
  readonly preview?: string;
  readonly now?: () => number;
}
export interface Opened {
  readonly cleanup: () => void;
  readonly opener: Element | undefined;
  readonly editor?: Editor;
}
export interface Settings {
  wm: WmSettings;
  picker: PickerSettings;
}
export interface Shared {
  readonly options: DesktopOptions;
  readonly wm: WindowManager;
  readonly windows: WindowsView;
  readonly opened: Map<number, Opened>;
  readonly settings: Settings;
  readonly announce: (text: string) => void;
  readonly preview: PreviewState;
}

export function activeElement(): Element | undefined {
  return document.activeElement ?? undefined;
}

export function focusWindow(shared: Shared, id: number | undefined) {
  const content = id === undefined ? undefined : shared.windows.content(id);
  const target = content?.querySelector<HTMLElement>("textarea, .tty, input, button");

  target?.focus();
}

export function closed(shared: Shared, pid: number) {
  const { wm, opened, options, announce } = shared;
  const window = wm.byPid(pid);

  if (!window) {
    return;
  }

  const entry = opened.get(window.id);

  entry?.cleanup();
  opened.delete(window.id);
  wm.remove(window.id);
  announce(`${window.title} closed`);

  const next = wm.focused();

  if (next !== undefined) {
    focusWindow(shared, next);
  } else if (entry?.opener instanceof HTMLElement && entry.opener.isConnected) {
    entry.opener.focus();
  } else {
    options.page.main.focus();
  }
}
