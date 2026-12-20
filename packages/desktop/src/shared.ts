import type { FileSystem } from "../../fs/src/index.ts";
import type { Kernel } from "../../kernel/src/index.ts";
import type { Binding } from "../../shell/src/index.ts";
import type { Editor, Problem } from "../../web-editor/src/index.ts";
import type { WindowManager, WindowsView } from "../../wm/src/index.ts";
import type { PreviewState } from "./preview.ts";
import type { PickerSettings, WmSettings } from "./settings.ts";

export const home = "/home/visitor";

export type AppEntry = Readonly<{
  name: string;
  description: string;
}>;
export type PageParts = Readonly<{
  main: HTMLElement;
  bar: HTMLElement;
  tasks: HTMLElement;
}>;
export type DesktopOptions = Readonly<{
  kernel: Kernel;
  fs: FileSystem;
  release: string;
  page: PageParts;
  commands: () => ReadonlyArray<Binding>;
  apps?: () => ReadonlyArray<AppEntry>;
  launch?: (name: string) => void;
  check?: (path: string) => Promise<ReadonlyArray<Problem>>;
  exit: () => Promise<void>;
  preview?: string;
  now?: () => number;
}>;
export type Opened = Readonly<{
  cleanup: () => void;
  opener: Element | undefined;
  editor?: Editor;
}>;
export interface Settings {
  wm: WmSettings;
  picker: PickerSettings;
}
export type Shared = Readonly<{
  options: DesktopOptions;
  wm: WindowManager;
  windows: WindowsView;
  opened: Map<number, Opened>;
  settings: Settings;
  announce: (text: string) => void;
  preview: PreviewState;
}>;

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
