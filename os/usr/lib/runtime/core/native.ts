import { create, type CoreConfig, type CoreEffect, type CoreMessage } from "@packages/core";
import { ask, type Tag } from "~/usr/lib/runtime/package";

const instance = create({});

export function createCore(config: CoreConfig = {}) {
  return create(config);
}

export function core<Key extends Tag<CoreEffect>>(message: CoreMessage, tag: Key) {
  return ask(instance, message, tag);
}
