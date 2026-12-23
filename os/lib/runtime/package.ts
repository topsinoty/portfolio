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
