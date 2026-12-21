import type { choose, download } from "./dialog.ts";
import type { Kernel } from "@packages/kernel";
import type { TerminalDisplay } from "@packages/tty";

import type { FileSystem, FsStatus } from "@packages/fs";
import type { Binding } from "@packages/shell";
import type { Problem, Editor } from "@packages/web-editor";

import type { Desk, Message, Rect } from "@packages/wm";

import type * as z from "zod/mini";
import type { wmSchema, pickerSchema } from "./schema.ts";

export type Windows = Readonly<{
  desk(): Desk;
  subscribe(listener: () => void): () => void;
  send(message: Message): void;
  open(program: string, parameters: ReadonlyArray<string>): Promise<number>;
}>;

export interface WindowsView {
  content(id: number): HTMLElement | undefined;
  dispose(): void;
}

export type Frame = Readonly<{
  root: HTMLElement;
  heading: HTMLElement;
  body: HTMLElement;
  maximize: HTMLButtonElement;
}>;

export type Drag = Readonly<{
  id: number;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  rect: Rect;
}>;

export type BarActions = Readonly<{
  terminal: () => void;
  search: () => void;
  exit: () => void;
  fullscreen: () => void;
}>;

export interface Bar {
  render(): void;
  dispose(): void;
}

export type BarParts = Readonly<{
  spaces: HTMLElement;
  tabs: HTMLElement;
  storage: HTMLElement;
  details: HTMLElement;
  full: HTMLButtonElement;
}>;

export type System = Pick<Kernel, "snapshot" | "subscribe">;

export type BarSources = Readonly<{
  wm: Windows;
  system: Pick<System, "snapshot">;
  release: string;
  status: () => FsStatus;
}>;

export type Choice<T extends string> = Readonly<{
  value: T;
  label: string;
}>;

export interface PreviewState {
  readonly session: string;
  generation: number;
  view?: HTMLIFrameElement;
  window?: number;
  delivered?: (generation: number, files: ReadonlyMap<string, Uint8Array>) => Promise<string>;
}

export type WmSettings = z.infer<typeof wmSchema>;

export type PickerSettings = z.infer<typeof pickerSchema>;

export type Loaded<T> = Readonly<{
  value: T;
  problem?: string;
}>;

export type Source = Readonly<{
  path: string;
  text: string;
}>;

export type Layer = Readonly<{
  value?: unknown;
  problem?: string;
}>;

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
  system: System;
  windows: Windows;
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
  wm: Windows;
  windows: WindowsView;
  opened: Map<number, Opened>;
  settings: Settings;
  announce: (text: string) => void;
  preview: PreviewState;
  terminals: Map<number, PromiseWithResolvers<TerminalDisplay>>;
}>;

export type Exit = "download" | "discard" | "cancel";

export type Found = Readonly<{
  path: string;
  type: "directory" | "file";
}>;

export interface Desktop {
  openTerminal(line?: string): Promise<number | undefined>;
  openEditor(path: string, line?: number): Promise<void>;
  pickFiles(start?: string, isMultiple?: boolean): Promise<ReadonlyArray<string>>;
  pickApps(): Promise<ReadonlyArray<string>>;
  search(): Promise<void>;
  reload(): Promise<string | undefined>;
  announce(text: string): void;
  choose: typeof choose;
  download: typeof download;
  unsaved(): ReadonlyArray<Readonly<{ path: string; text: string }>>;
  showTerminal(pid: number, port: MessagePort): Promise<void>;
  showWindow(name: string, pid: number, parameters: ReadonlyArray<string>): Promise<void>;
  nextPreview(): Readonly<{ generation: number; base: string }>;
  showPreview(
    generation: number,
    files: ReadonlyMap<string, Uint8Array>,
  ): Promise<string | undefined>;
  dispose(): void;
}
