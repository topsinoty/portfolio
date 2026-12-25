import { core as wit } from "@modules/core@1";
import { findTagged } from "~/lib/runtime/package";

type Effect = wit.Effect;

export function createCore() {
  return wit.Instance.create();
}

const shared = createCore();

export function answer<Tag extends Effect["tag"]>(
  instance: wit.Instance,
  message: wit.Message,
  tag: Tag,
) {
  const effects = instance.step(message);
  const failed = effects.find((effect) => effect.tag === "failed");

  if (failed && tag !== failed.tag) {
    throw new Error(failed.val);
  }

  return findTagged(effects, tag);
}

export function core<Tag extends Effect["tag"]>(message: wit.Message, tag: Tag) {
  return answer(shared, message, tag);
}
