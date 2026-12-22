import { messageOf } from "~/usr/lib/runtime/core";
import { create, type Effect, type Message, type SearchSource } from "@packages/desktop";
import type { Entry } from "@packages/picker";
import type { FileSystem } from "~/usr/lib/runtime/filesystem";
import { perform } from "~/usr/lib/system/call";
import { collect } from "~/usr/lib/runtime/package";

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

  function found(effect: Effect) {
    if ("found" in effect) {
      walks.get(effect.found.id)?.resolve(effect.found.paths);
      walks.delete(effect.found.id);
    } else {
      return;
    }
  }

  function step(message: Message) {
    for (const effect of instance.step(message)) {
      if ("call" in effect) {
        void call(effect.call.request, effect.call);
      }

      if ("settings" in effect) {
        for (const load of loads.splice(0)) {
          load.resolve(effect.settings);
        }
      }

      found(effect);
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
    shortcut(shortcut: Extract<Message, { shortcut: unknown }>["shortcut"]) {
      return collect(instance.step({ shortcut }), "shortcut")[0]?.actions;
    },
    storageText(backend: string, isReadOnly: boolean): string {
      const message = {
        storage: {
          backend,
          readOnly: isReadOnly,
        },
      };

      return collect(instance.step(message), "storageText")[0]?.text ?? "";
    },
    searchEntries(
      apps: ReadonlyArray<SearchSource>,
      commands: ReadonlyArray<SearchSource>,
      files: ReadonlyArray<string>,
    ): Array<Entry> {
      const message = {
        searchEntries: {
          apps: [...apps],
          commands: [...commands],
          files: [...files],
        },
      };

      return collect(instance.step(message), "searchEntries")[0]?.entries ?? [];
    },
  };
}
