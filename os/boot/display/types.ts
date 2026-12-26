import type { app } from "@modules/app@1";
import type { WindowLayer } from "~/boot/display/frames";
import type { choose, download } from "~/boot/display/dialog";
import type { Kernel } from "~/lib/runtime/kernel";
import type { FileSystem } from "~/lib/runtime/filesystem";
import type { Rect } from "~/boot/display/desk";
import type { Surfaces } from "~/boot/display/surfaces";

export type Drag = Readonly<{
  id: number;
  mode: "move" | "resize";
  startX: number;
  startY: number;
  rect: Rect;
}>;

export type BarActions = Readonly<{
  request: (request: app.Request) => void;
  exit: () => void;
  fullscreen: () => void;
}>;

export type System = Pick<Kernel, "snapshot" | "subscribe">;

export type Choice<T extends string> = Readonly<{ value: T; label: string }>;

export type PageParts = Readonly<{ main: HTMLElement; bar: HTMLElement; tasks: HTMLElement }>;

export type DisplayOptions = Readonly<{
  system: System;
  surfaces: Surfaces;
  fs: FileSystem;
  release: string;
  page: PageParts;
  exit: () => Promise<void>;
  now?: () => number;
}>;

export type Shared = Readonly<{
  options: DisplayOptions;
  surfaces: Surfaces;
  windows: WindowLayer;
  announce: (text: string) => void;
}>;

export interface Display {
  announce(text: string): void;
  choose: typeof choose;
  download: typeof download;
  dispose(): void;
}
