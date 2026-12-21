import { messageOf } from "@packages/core";
import { create, type Effect, type Message } from "@packages/desktop";
import type { FileSystem } from "@packages/fs";
import { perform } from "~/usr/lib/system/call";

export function connectDesktop(fs: FileSystem, home: string) {
  type Settled = Extract<Effect, { settings: unknown }>["settings"];
  const instance = create({ home });
  const loads: Array<PromiseWithResolvers<Settled>> = [];
  const walks = new Map<number, PromiseWithResolvers<Array<string>>>();
  const counter = { walk: 0 };

  async function call(request: number, effect: Extract<Effect, { call: unknown }>["call"]) {
    try {
      step({
        replied: {
          request,
          reply: await perform(fs, effect.call),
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

  function step(message: Message) {
    for (const effect of instance.step(message)) {
      if ("call" in effect) {
        void call(effect.call.request, effect.call);
      } else if ("settings" in effect) {
        for (const load of loads.splice(0)) {
          load.resolve(effect.settings);
        }
      } else {
        walks.get(effect.found.id)?.resolve(effect.found.paths);
        walks.delete(effect.found.id);
      }
    }
  }

  return {
    load() {
      const pending = Promise.withResolvers<Settled>();

      loads.push(pending);
      step("load");

      return pending.promise;
    },
    walk(roots: ReadonlyArray<string>) {
      counter.walk += 1;
      const id = counter.walk;
      const pending = Promise.withResolvers<Array<string>>();

      walks.set(id, pending);

      step({
        walk: {
          id,
          roots: [...roots],
        },
      });

      return pending.promise;
    },
  };
}
