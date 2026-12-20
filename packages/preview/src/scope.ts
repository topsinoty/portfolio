export interface Extendable extends Event {
  readonly waitUntil: (promise: Promise<unknown>) => void;
}
export interface FetchLike extends Extendable {
  readonly request: Request;
  readonly respondWith: (response: Promise<Response>) => void;
}
export interface PortMessage extends Extendable {
  readonly data: unknown;
  readonly origin: string;
  readonly ports: ReadonlyArray<MessagePort>;
}

export function isExtendable(event: Event): event is Extendable {
  return "waitUntil" in event && typeof event.waitUntil === "function";
}

export function isFetch(event: Event): event is FetchLike {
  return isExtendable(event) && "request" in event && event.request instanceof Request;
}

export function isPortMessage(event: Event): event is PortMessage {
  return isExtendable(event) && "ports" in event && "data" in event && "origin" in event;
}

export async function invoke(target: unknown, name: string): Promise<unknown> {
  await Promise.resolve();

  const method: unknown =
    typeof target === "object" && target ? Reflect.get(target, name) : undefined;

  return typeof method === "function" ? Reflect.apply(method, target, []) : undefined;
}
