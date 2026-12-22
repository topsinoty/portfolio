import type { DefaultTreeAdapterMap } from "parse5";
import type { Session } from "@packages/preview";

export type { Session } from "@packages/preview";

import type * as z from "zod/mini";
import type { deliverySchema, requestSchema, replySchema } from "~/usr/lib/runtime/preview/schema";

export type Delivery = z.infer<typeof deliverySchema>;

export type PreviewRequest = z.infer<typeof requestSchema>;

export type PreviewReply = z.infer<typeof replySchema>;

export type PreviewAddress = Readonly<{
  session: string;
  generation: number;
  path: string;
}>;

export type PreviewCache = Readonly<{
  put: (key: string, bytes: Uint8Array) => Promise<void>;
  get: (key: string) => Promise<Uint8Array | undefined>;
  drop: (prefix: string) => Promise<void>;
  sessions: () => Promise<Map<string, Session>>;
  saveSessions: (sessions: ReadonlyMap<string, Session>) => Promise<void>;
}>;

export type StoreOutcome =
  Readonly<{ type: "stored"; generation: number }> | Readonly<{ type: "refused"; reason: string }>;

export type DiscardOutcome =
  | Readonly<{ type: "discarded" }>
  | Readonly<{
      type: "refused";
      reason: string;
    }>;

export type PreviewStore = Readonly<{
  deliver: (delivery: Delivery) => Promise<StoreOutcome>;
  read: (pathname: string) => Promise<Uint8Array | undefined>;
  discard: (session: string) => Promise<DiscardOutcome>;
  sweep: () => Promise<void>;
}>;

export type PreviewAssets = Readonly<{
  host: Uint8Array;
  sw: Uint8Array;
}>;

export type PreviewClient = Readonly<{
  session: string;
  deliver: (generation: number, files: ReadonlyMap<string, Uint8Array>) => Promise<string>;
  dispose: () => Promise<void>;
}>;

export type Node = DefaultTreeAdapterMap["node"];

export type Extendable = Event &
  Readonly<{
    waitUntil: (promise: Promise<unknown>) => void;
  }>;

export type FetchLike = Extendable &
  Readonly<{
    request: Request;
    respondWith: (response: Promise<Response>) => void;
  }>;

export type PortMessage = Extendable &
  Readonly<{
    data: unknown;
    origin: string;
    ports: ReadonlyArray<MessagePort>;
  }>;
