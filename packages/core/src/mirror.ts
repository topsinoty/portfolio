import { listeners } from "./listeners.ts";
import type { Link } from "./port.ts";

type Changes<State> = Readonly<{ changed(state: State): void }>;
type Exposing = Pick<Link<Changes<unknown>>, "expose">;

export type Source<State> = Readonly<{
  snapshot(): State;
  subscribe(listener: () => void): () => void;
}>;

export type Mirror<State> = Readonly<{
  state(): State;
  subscribe(listener: () => void): () => void;
}>;

export function publish<State>(channel: Link<Changes<State>>, source: Source<State>) {
  function push() {
    channel.send("changed", source.snapshot());
  }

  push();
  channel.signal.addEventListener("abort", source.subscribe(push), { once: true });
}

export async function mirror<State>(channel: Exposing): Promise<Mirror<State>> {
  const changes = listeners<[]>();
  const { promise, resolve } = Promise.withResolvers<State>();
  const latest: { state?: State } = {};

  channel.expose<Changes<State>>({
    changed(state) {
      latest.state = state;
      resolve(state);
      changes.emit();
    },
  });

  const first = await promise;

  return {
    state: () => latest.state ?? first,
    subscribe: changes.add,
  };
}
