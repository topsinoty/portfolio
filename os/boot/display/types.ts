import type { manager } from "@packages/wm";
import type { choose, download } from "~/boot/display/dialog";
import type { Kernel } from "~/lib/runtime/kernel";
import type { TerminalDisplay, Transcript } from "~/boot/display/terminal";

import type { FileSystem, FsStatus } from "~/lib/runtime/filesystem";
import type { Binding } from "~/lib/command";

export type Windows = Readonly<{
  desk(): manager.Desk;
  subscribe(listener: () => void): () => void;
  send(message: manager.Message): void;
  open(program: string, parameters: ReadonlyArray<string>): Promise<number>;
  exec(program: string, parameters: ReadonlyArray<string>): Promise<void>;
  key(key: string): Promise<manager.Desk>;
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
  rect: manager.Rect;
}>;

export type BarActions = Readonly<{
  terminal: () => void;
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

export interface Display {
  openTerminal(line?: string): Promise<number | undefined>;
  open(command: string, parameters: ReadonlyArray<string>): Promise<void>;
  announce(text: string): void;
  choose: typeof choose;
  download: typeof download;
  showTerminal(pid: number, port: MessagePort, transcript: Transcript): Promise<void>;
  dispose(): void;
}
