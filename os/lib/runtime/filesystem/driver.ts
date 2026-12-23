import { messageOf } from "~/lib/runtime/core";
import { files } from "@packages/kernel";
import { changed, changeOf, editOf } from "~/lib/runtime/filesystem/edits";
import type { Base, OverlayOptions } from "~/lib/runtime/filesystem/types";
import { findTagged } from "~/lib/runtime/package";

type Answer = files.Answer;

export type Key = Answer["tag"];

function pick<K extends Key>(value: Answer | undefined, key: K) {
  return findTagged(value ? [value] : [], key);
}

export function connect(base: Base, options: OverlayOptions) {
  type Message = files.FilesMessage;

  const instance = files.Instance.create({
    index: [...base.index],
    directories: [...(base.directories ?? [])],
    changes: (options.changes ?? []).map((change) => changed(change)),
    revision: options.revision ?? 0,
    readOnly: options.readOnly ?? false,
    backend: options.backend ?? "memory",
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
        tag: "filled",
        val: {
          path,
          bytes: await base.read(path),
        },
      });
    } catch (error) {
      step({
        tag: "unavailable",
        val: {
          path,
          error: messageOf(error),
        },
      });
    }
  }

  async function persist({ request, expected, revision, changes }: files.Persist) {
    try {
      await options.persist?.(
        expected,
        revision,
        changes.map((change) => changeOf(change)),
      );

      step({
        tag: "persisted",
        val: request,
      });
    } catch (error) {
      step({
        tag: "unsaved",
        val: {
          request,
          error: messageOf(error),
        },
      });
    }
  }

  function handle(effect: files.FilesEffect) {
    if (effect.tag === "reply") {
      return settle(effect.val.request, effect.val.answer);
    }

    if (effect.tag === "rejected") {
      return settle(effect.val.request, new Error(effect.val.error));
    }

    if (effect.tag === "fetch") {
      void fetch(effect.val);

      return undefined;
    }

    if (effect.tag === "persist") {
      void persist(effect.val);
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

  function query<K extends Key>(key: K, build: (request: number) => Message) {
    counter.next += 1;

    return pick(step(build(counter.next)), key);
  }

  function beginTransaction(
    revision: number,
    entries: ReadonlyArray<readonly [string, Uint8Array]>,
  ) {
    counter.next += 1;
    const id = counter.next;

    findTagged(
      instance.step({
        tag: "begin-transaction",
        val: {
          id,
          revision,
          entries: entries.map(([path, value]): [string, Uint8Array] => [path, value]),
        },
      }),
      "transaction-begun",
    );

    return id;
  }

  function transactionValue(id: number, path: string): Uint8Array | undefined {
    return findTagged(
      instance.step({
        tag: "read-transaction",
        val: {
          id,
          path,
        },
      }),
      "transaction-value",
    ).val.value;
  }

  function transactionChange(message: Message) {
    findTagged(instance.step(message), "transaction-changed");
  }

  function transactionEdits(id: number) {
    const { revision, edits } = findTagged(
      instance.step({
        tag: "take-transaction",
        val: id,
      }),
      "transaction-edits",
    ).val;

    return {
      revision,
      edits: edits.map((edit) => editOf(edit)),
    };
  }

  function dropTransaction(id: number) {
    findTagged(
      instance.step({
        tag: "drop-transaction",
        val: id,
      }),
      "transaction-dropped",
    );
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
