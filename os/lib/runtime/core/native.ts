import { core as wit } from "@packages/core";

type Effect = wit.Effect;

export function createCore(config: wit.Config = {}) {
  return wit.Instance.create(config);
}

const shared = createCore();

export function answer<Tag extends Effect["tag"]>(
  instance: wit.Instance,
  message: wit.Message,
  tag: Tag,
) {
  const effects = instance.step(message);

  const found = effects.find(
    (effect): effect is Extract<Effect, { tag: Tag }> => effect.tag === tag,
  );

  if (found) {
    return found;
  }

  const failed = effects.find((effect) => effect.tag === "failed");

  throw new Error(failed?.val ?? `EXPECTED_${tag}`);
}

export function core<Tag extends Effect["tag"]>(message: wit.Message, tag: Tag) {
  return answer(shared, message, tag);
}
