import type { choose, download } from "~/boot/display/dialog";
import type { Kernel } from "~/usr/lib/runtime/kernel";
import type { TerminalDisplay } from "~/boot/display/terminal";

import type { FileSystem, FsStatus } from "~/usr/lib/runtime/filesystem";
import type { Binding } from "~/usr/lib/command";
import type { Problem } from "@packages/web-editor";
import type { EditorHandle } from "~/boot/display/editing";

import type { Desk, Message, Rect } from "@packages/wm";

import type { PickRequest } from "~/usr/lib/runtime/ports";
import type { Match } from "@packages/picker";
import type { connectLogic } from "~/boot/display/logic";

export type Windows = Readonly<{
  desk(): Desk;
  subscribe(listener: () => void): () => void;
  send(message: Message): void;
  open(program: string, parameters: ReadonlyArray<string>): Promise<number>;
  exec(program: string, parameters: ReadonlyArray<string>): Promise<void>;
  key(key: string): Promise<Desk>;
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
  storageText: (status: FsStatus) => string;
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

export type AppEntry = Readonly<{
  name: string;
  description: string;
}>;

export type PageParts = Readonly<{
  main: HTMLElement;
  bar: HTMLElement;
  tasks: HTMLElement;
}>;

export type DisplayOptions = Readonly<{
  system: System;
  windows: Windows;
  fs: FileSystem;
  release: string;
  page: PageParts;
  commands: () => Promise<ReadonlyArray<Binding>>;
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
  editor?: EditorHandle;
}>;

export type Shared = Readonly<{
  options: DisplayOptions;
  wm: Windows;
  logic: ReturnType<typeof connectLogic>;
  windows: WindowsView;
  opened: Map<number, Opened>;
  announce: (text: string) => void;
  preview: PreviewState;
  terminals: Map<number, PromiseWithResolvers<TerminalDisplay>>;
}>;

export type Exit = "download" | "discard" | "cancel";

export interface Display {
  openTerminal(line?: string): Promise<number | undefined>;
  openEditor(path: string, line?: number): Promise<void>;
  pick(
    request: PickRequest,
    filter: (query: string, limit: number) => Promise<ReadonlyArray<Match>>,
  ): Promise<ReadonlyArray<string>>;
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
