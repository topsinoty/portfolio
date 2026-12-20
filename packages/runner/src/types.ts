import type { SystemMessage, AppMessage } from "../../app-protocol/src/index.ts";
import type * as z from "zod/mini";
import type { siteSchema, runnerSchema } from "./protocol.ts";

export type AppFormat = "html" | "js" | "wasm";

export type AppCheck =
  Readonly<{ ok: true }> | Readonly<{ ok: false; code: "UNSUPPORTED_FORMAT" | "APP_TOO_LARGE" }>;

export type SiteMessage = z.infer<typeof siteSchema>;

export type RunnerMessage = z.infer<typeof runnerSchema>;

export type Load = Extract<SiteMessage, { type: "load" }>;

export type AppFrame = Readonly<{
  frame: HTMLIFrameElement;
  send: (message: SystemMessage) => void;
  onMessage: (listener: (message: AppMessage) => void) => void;
  onEnd: (listener: (error?: string) => void) => void;
  stop: (reason: string) => void;
}>;

export interface Running {
  readonly instance: string;
  readonly frame: HTMLIFrameElement;
  readonly app: MessagePort;
  isReady: boolean;
  timer: ReturnType<typeof setTimeout>;
}
