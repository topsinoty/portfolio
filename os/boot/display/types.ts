import type { choose, download } from "~/boot/display/dialog";
import type { Kernel } from "~/usr/lib/runtime/kernel";
import type { TerminalDisplay, Transcript } from "~/boot/display/terminal";

import type { FileSystem, FsStatus } from "~/usr/lib/runtime/filesystem";
import type { Binding } from "~/usr/lib/command";
import type { EditorHandle } from "~/boot/display/editing";

import type { Desk, Message, Rect } from "@packages/wm";

import type { PickRequest } from "~/usr/lib/runtime/ports";
import type { Match } from "@packages/picker";

export type Windows = Readonly<{
  desk(): Desk;
  subscribe(listener: () => void): () => void;
  send(message: Message): void;
  open(program: string, parameters: ReadonlyArray<string>): Promise<number>;
  exec(program: string, parameters: ReadonlyArray<string>): Promise<void>;
  key(key: string): Promise<Desk>;
}>;

export interface WindowsView {
  content(pid: number): HTMLElement | undefined;
  refresh(): void;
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
  exit: () => Promise<void>;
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
  windows: WindowsView;
  opened: Map<number, Opened>;
  isAlive: (pid: number) => boolean;
  announce: (text: string) => void;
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
  showTerminal(pid: number, port: MessagePort, transcript: Transcript): Promise<void>;
  showEditor(pid: number, parameters: ReadonlyArray<string>): Promise<void>;
  dispose(): void;
}
