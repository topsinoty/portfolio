import { messageOf } from "~/usr/lib/runtime/core";
import { createFiles, type Answer, type FilesEffect, type FilesMessage } from "@packages/kernel";
import type { Base, OverlayOptions } from "~/usr/lib/runtime/filesystem/types";
import { answer, type Tag } from "~/usr/lib/runtime/package";

export type Key = Tag<Answer>;

function pick<K extends Key>(value: Answer | undefined, key: K) {
  return answer(value ? [value] : [], key);
}

export function connect(base: Base, options: OverlayOptions) {
  type PersistEffect = Extract<FilesEffect, { persist: unknown }>["persist"];

  const instance = createFiles({
    index: [...base.index],
    directories: [...(base.directories ?? [])],
    changes: [...(options.changes ?? [])],
    ...(options.revision !== undefined && { revision: options.revision }),
    ...(options.readOnly !== undefined && { readOnly: options.readOnly }),
    ...(options.backend && { backend: options.backend }),
    ...(options.reason !== undefined && { reason: options.reason }),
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

  function handle(effect: FilesEffect) {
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

  function step(message: FilesMessage): Answer | undefined {
    const outcomes = instance.step(message).map((effect) => handle(effect));
    const failure = outcomes.find((outcome) => outcome instanceof Error);

    if (failure) {
      throw failure;
    }

    return outcomes.find(
      (outcome): outcome is Answer => outcome !== undefined && !(outcome instanceof Error),
    );
  }

  function query<K extends Key>(key: K, build: (request: number) => FilesMessage) {
    counter.next += 1;

    return pick(step(build(counter.next)), key);
  }

  function beginTransaction(
    revision: number,
    entries: ReadonlyArray<readonly [string, Uint8Array]>,
  ) {
    counter.next += 1;
    const id = counter.next;
    const files = entries.map(([path, value]): [string, Uint8Array] => [path, value]);

    answer(
      instance.step({
        beginTransaction: {
          id,
          revision,
          entries: files,
        },
      }),
      "transactionBegun",
    );

    return id;
  }

  function transactionValue(id: number, path: string): Uint8Array | undefined {
    return answer(
      instance.step({
        readTransaction: {
          id,
          path,
        },
      }),
      "transactionValue",
    ).value;
  }

  function transactionChange(message: FilesMessage) {
    answer(instance.step(message), "transactionChanged");
  }

  function transactionEdits(id: number) {
    return answer(instance.step({ takeTransaction: { id } }), "transactionEdits");
  }

  function dropTransaction(id: number) {
    answer(instance.step({ dropTransaction: { id } }), "transactionDropped");
  }

  async function ask<K extends Key>(key: K, build: (request: number) => FilesMessage) {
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
