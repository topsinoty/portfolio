export type Tag<Effect> = Effect extends string ? never : keyof Effect & string;

type Instance<Message, Effect> = Readonly<{ step(message: Message): Array<Effect> }>;

function isTagged<Effect, Key extends string>(
  effect: Effect,
  tag: Key,
): effect is Extract<Effect, Readonly<Record<Key, unknown>>> {
  return effect instanceof Object && Object.hasOwn(effect, tag);
}

function failure(effects: ReadonlyArray<unknown>) {
  const failed = effects
    .map((effect) => (effect instanceof Object && "failed" in effect ? effect.failed : undefined))
    .find((payload) => payload instanceof Object && "error" in payload);

  return failed instanceof Object && "error" in failed && typeof failed.error === "string"
    ? failed.error
    : undefined;
}

export function collect<Effect, Key extends Tag<Effect>>(effects: ReadonlyArray<Effect>, tag: Key) {
  return effects.filter((effect) => isTagged(effect, tag)).map((effect) => effect[tag]);
}

export function answer<Effect, Key extends Tag<Effect>>(effects: ReadonlyArray<Effect>, tag: Key) {
  const found = effects.find((effect) => isTagged(effect, tag));

  if (found === undefined) {
    throw new Error(failure(effects) ?? `EXPECTED_${tag}`);
  }

  return found[tag];
}

export function ask<Message, Effect, Key extends Tag<Effect>>(
  instance: Instance<Message, Effect>,
  message: Message,
  tag: Key,
) {
  return answer(instance.step(message), tag);
}

export function findTagged<Effect extends Readonly<{ tag: string }>, Key extends Effect["tag"]>(
  effects: ReadonlyArray<Effect>,
  tag: Key,
) {
  const found = effects.find(
    (effect): effect is Extract<Effect, { tag: Key }> => effect.tag === tag,
  );

  if (!found) {
    throw new Error(`EXPECTED_${tag}`);
  }

  return found;
}
