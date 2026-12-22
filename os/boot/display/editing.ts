import { messageOf } from "~/usr/lib/runtime/core";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { create, type Effect, type Message, type Problem, type State } from "@packages/web-editor";
import { perform } from "~/usr/lib/system/call";

export function connectEditor(fs: FileSystem) {
  type Request = Extract<Effect, { call: unknown }>["call"];
  const instance = create({});
  const listeners = new Set<() => void>();
  const opening = new Map<string, PromiseWithResolvers<undefined>>();
  const saving: Array<PromiseWithResolvers<undefined>> = [];
  let state: State = instance.save();

  async function call({ request, call: work }: Request) {
    try {
      step({
        replied: {
          request,
          reply: await perform(fs, work),
        },
      });
    } catch (error) {
      step({
        failed: {
          request,
          error: messageOf(error),
        },
      });
    }
  }

  function apply(effect: Effect) {
    if ("call" in effect) {
      void call(effect.call);
    } else if ("render" in effect) {
      state = effect.render;

      for (const listener of listeners) {
        listener();
      }
    } else if ("opened" in effect) {
      opening.get(effect.opened.path)?.resolve(undefined);
      opening.delete(effect.opened.path);
    } else if ("refused" in effect) {
      opening.get(effect.refused.path)?.reject(new Error(effect.refused.error));
      opening.delete(effect.refused.path);
    } else {
      for (const pending of saving.splice(0)) {
        pending.resolve(undefined);
      }
    }
  }

  function step(message: Message) {
    for (const effect of instance.step(message)) {
      apply(effect);
    }
  }

  return {
    state: () => state,
    open(path: string, line?: number) {
      const pending = Promise.withResolvers<undefined>();

      opening.set(path, pending);

      step({
        open: {
          path,
          ...(line !== undefined && { line }),
        },
      });

      return pending.promise;
    },
    edit(value: string) {
      step({ edit: { value } });
    },
    save() {
      const pending = Promise.withResolvers<undefined>();

      saving.push(pending);
      step("save");

      return pending.promise;
    },
    problems(problems: ReadonlyArray<Problem>) {
      step({ problems: { problems: [...problems] } });
    },
    subscribe(listener: () => void) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export type EditorHandle = ReturnType<typeof connectEditor>;
