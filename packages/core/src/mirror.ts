import { listeners } from "./listeners.ts";
import type { Link } from "./port.ts";

export type Observed<State> = Readonly<{
  state(): State;
  subscribe(listener: () => void): () => void;
}>;

interface Changes<State> {
  changed(state: State): void;
}

export function publish<State>(channel: Link<Changes<State>>, source: Observed<State>) {
  function push() {
    channel.send("changed", source.state());
  }

  push();
  channel.signal.addEventListener("abort", source.subscribe(push), { once: true });
}

export async function mirror<State>(
  channel: Pick<Link<Changes<State>>, "expose">,
): Promise<Observed<State>> {
  const changes = listeners<[]>();
  const first = Promise.withResolvers<State>();
  let current: State | undefined;

  channel.expose<Changes<State>>({
    changed(state) {
      current = state;
      first.resolve(state);
      changes.emit();
    },
  });

  const initial = await first.promise;

  return {
    state: () => current ?? initial,
    subscribe: changes.add,
  };
}
