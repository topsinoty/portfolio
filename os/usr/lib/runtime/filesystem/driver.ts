import { messageOf } from "~/usr/lib/runtime/core";
import { create, type Answer, type Effect, type Message } from "@packages/fs";
import type { Base, OverlayOptions } from "~/usr/lib/runtime/filesystem/types";

export type Key = Answer extends infer Item ? (Item extends Item ? keyof Item : never) : never;
type Value<K extends Key> = Extract<Answer, Record<K, unknown>>[K];

function hasKey<K extends Key>(
  answer: Answer,
  key: K,
): answer is Extract<Answer, Record<K, unknown>> {
  return Object.hasOwn(answer, key);
}

function pick<K extends Key>(answer: Answer | undefined, key: K): Value<K> {
  if (answer && hasKey(answer, key)) {
    return answer[key];
  }

  throw new Error("UNEXPECTED_ANSWER");
}

export function connect(base: Base, options: OverlayOptions) {
  type PersistEffect = Extract<Effect, { persist: unknown }>["persist"];

  const instance = create({
    index: [...base.index],
    directories: [...(base.directories ?? [])],
    changes: [...(options.changes ?? [])],
    revision: options.revision ?? 0,
    readOnly: options.readOnly ?? false,
  });

  const waiting = new Map<number, PromiseWithResolvers<Answer>>();
  const counter = { next: 0 };

  function settle(request: number, outcome: Answer | Error) {
    const pending = waiting.get(request);

    waiting.delete(request);

    if (!pending) {
      return outcome;
    }

    if (outcome instanceof Error) {
      pending.reject(outcome);
    } else {
      pending.resolve(outcome);
    }

    return undefined;
  }

  async function fetch(path: string) {
    try {
      step({
        filled: {
          path,
          bytes: await base.read(path),
        },
      });
    } catch (error) {
      step({
        unavailable: {
          path,
          error: messageOf(error),
        },
      });
    }
  }

  async function persist({ request, expected, revision, changes }: PersistEffect) {
    try {
      await options.persist?.(expected, revision, changes);
      step({ persisted: { request } });
    } catch (error) {
      step({
        unsaved: {
          request,
          error: messageOf(error),
        },
      });
    }
  }

  function handle(effect: Effect) {
    if ("reply" in effect) {
      return settle(effect.reply.request, effect.reply.answer);
    }

    if ("rejected" in effect) {
      return settle(effect.rejected.request, new Error(effect.rejected.error));
    }

    if ("fetch" in effect) {
      void fetch(effect.fetch.path);
    } else if ("persist" in effect) {
      void persist(effect.persist);
    } else {
      return undefined;
    }

    return undefined;
  }

  function step(message: Message): Answer | undefined {
    const outcomes = instance.step(message).map((effect) => handle(effect));
    const failure = outcomes.find((outcome) => outcome instanceof Error);

    if (failure) {
      throw failure;
    }

    return outcomes.find(
      (outcome): outcome is Answer => outcome !== undefined && !(outcome instanceof Error),
    );
  }

  function query<K extends Key>(key: K, build: (request: number) => Message): Value<K> {
    counter.next += 1;

    return pick(step(build(counter.next)), key);
  }

  function direct(message: Message): Effect {
    const [effect] = instance.step(message);

    if (!effect) {
      throw new Error("EMPTY_EFFECT");
    }

    return effect;
  }

  function beginTransaction(
    revision: number,
    entries: ReadonlyArray<readonly [string, Uint8Array]>,
  ) {
    counter.next += 1;
    const id = counter.next;
    const files = entries.map(([path, value]): [string, Uint8Array] => [path, value]);

    const effect = direct({
      beginTransaction: {
        id,
        revision,
        entries: files,
      },
    });

    if ("transactionBegun" in effect) {
      return id;
    }

    throw new Error("UNEXPECTED_EFFECT");
  }

  function transactionValue(id: number, path: string): Uint8Array | undefined {
    const effect = direct({
      readTransaction: {
        id,
        path,
      },
    });

    if ("transactionValue" in effect) {
      return effect.transactionValue.value;
    }

    throw new Error("UNEXPECTED_EFFECT");
  }

  function transactionChange(message: Message) {
    const effect = direct(message);

    if (!("transactionChanged" in effect)) {
      throw new Error("UNEXPECTED_EFFECT");
    }
  }

  function transactionEdits(id: number) {
    const effect = direct({ takeTransaction: { id } });

    if ("transactionEdits" in effect) {
      return effect.transactionEdits;
    }

    throw new Error("UNEXPECTED_EFFECT");
  }

  function dropTransaction(id: number) {
    const effect = direct({ dropTransaction: { id } });

    if (!("transactionDropped" in effect)) {
      throw new Error("UNEXPECTED_EFFECT");
    }
  }

  async function ask<K extends Key>(key: K, build: (request: number) => Message) {
    counter.next += 1;
    const request = counter.next;
    const pending = Promise.withResolvers<Answer>();

    waiting.set(request, pending);

    try {
      step(build(request));
    } catch (error) {
      settle(request, error instanceof Error ? error : new Error(messageOf(error)));
    }

    return pick(await pending.promise, key);
  }

  return {
    query,
    ask,
    beginTransaction,
    transactionValue,
    transactionChange,
    transactionEdits,
    dropTransaction,
  };
}
