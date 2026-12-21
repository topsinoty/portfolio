import { create } from "../build/index.js";

const instance = create({});

export function createCore(config: { capacity?: number } = {}) {
  return create(config);
}

type Message = Parameters<typeof instance.step>[0];
type Effect = ReturnType<typeof instance.step>[number];

export function core(message: Message): Effect {
  const [effect] = instance.step(message);

  if (!effect) {
    throw new Error("CORE_NO_EFFECT");
  }

  return effect;
}

export function canonicalize(value: unknown): string {
  const effect = core({
    type: "canonicalize",
    value: JSON.stringify(value),
  });

  if (effect.type === "failed") {
    throw new Error(effect.error);
  }

  if (effect.type !== "canonicalized") {
    throw new Error("CORE_NO_CANONICAL_JSON");
  }

  return effect.value;
}
