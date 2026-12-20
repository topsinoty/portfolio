import type * as z from "zod/mini";
import type { appSchema, systemSchema } from "./messages.ts";

export type AppMessage = z.infer<typeof appSchema>;

export type SystemMessage = z.infer<typeof systemSchema>;

export type Init = Extract<SystemMessage, { type: "init" }>;

export type Event = Extract<SystemMessage, { type: "event" }>;

export type Result = Extract<SystemMessage, { type: "result" }>;

export type App = Readonly<{
  init: Init;
  ready: () => void;
  write: (text: string, stream?: "stdout" | "stderr") => void;
  open: (name: string, reason: string) => Promise<number>;
  call: (handle: number, method: string, values?: Record<string, unknown>) => Promise<unknown>;
  close: (handle: number) => void;
  on: (handle: number, listener: (event: Event) => void) => void;
  onStdin: (listener: (text: string) => void) => void;
  onStop: (listener: (reason: string) => void) => void;
  exit: (code: number) => void;
}>;

export type State = Readonly<{
  pending: Map<string, PromiseWithResolvers<unknown>>;
  handles: Map<number, (event: Event) => void>;
  input: Array<(text: string) => void>;
  stops: Array<(reason: string) => void>;
  started: PromiseWithResolvers<Init>;
}>;
