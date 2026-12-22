import { type Effect, type Session, restore } from "@packages/preview";
import type { PreviewCache, PreviewStore } from "~/usr/lib/runtime/preview/types";
import { collect } from "~/usr/lib/runtime/package";

function instance(sessions: ReadonlyMap<string, Session>) {
  return restore({ sessions: Object.fromEntries(sessions) });
}

function outcome(effects: ReadonlyArray<Effect>, value: Uint8Array | undefined) {
  const [stored] = collect(effects, "stored");
  const [refused] = collect(effects, "refused");
  const isDiscarded = effects.includes("discarded");
  let result = "missing";

  if (stored) {
    result = "stored";
  }

  if (isDiscarded) {
    result = "discarded";
  }

  if (refused) {
    result = "refused";
  }

  return {
    generation: stored?.generation ?? 0,
    reason: refused?.reason ?? "",
    result,
    value,
  };
}

async function apply(cache: PreviewCache, effects: ReadonlyArray<Effect>) {
  await Promise.all(collect(effects, "put").map(async ({ key, bytes }) => cache.put(key, bytes)));

  await Promise.all(collect(effects, "drop").map(async ({ prefix }) => cache.drop(prefix)));

  await Promise.all(
    collect(effects, "save").map(async ({ sessions }) =>
      cache.saveSessions(new Map(Object.entries(sessions))),
    ),
  );

  const [read] = collect(effects, "get");
  const value = read ? await cache.get(read.key) : undefined;

  return outcome(effects, value);
}

export function createPreviewStore(cache: PreviewCache, now: () => number): PreviewStore {
  return {
    async deliver(delivery) {
      const current = instance(await cache.sessions());

      const effects: Array<Effect> = current.step({
        deliver: {
          session: delivery.session,
          generation: delivery.generation,
          files: delivery.files,
          now: now(),
        },
      });

      const answer = await apply(cache, effects);

      return answer.result === "stored"
        ? {
            type: "stored",
            generation: answer.generation,
          }
        : {
            type: "refused",
            reason: answer.reason || "The preview was not stored",
          };
    },
    async read(pathname) {
      const current = instance(await cache.sessions());

      const effects: Array<Effect> = current.step({
        read: {
          pathname,
          now: now(),
        },
      });

      const answer = await apply(cache, effects);

      return answer.value;
    },
    async discard(session) {
      const current = instance(await cache.sessions());
      const effects: Array<Effect> = current.step({ discard: { session } });
      const answer = await apply(cache, effects);

      return answer.result === "discarded"
        ? { type: "discarded" }
        : {
            type: "refused",
            reason: answer.reason || "The preview was not discarded",
          };
    },
    async sweep() {
      const current = instance(await cache.sessions());
      const effects: Array<Effect> = current.step({ sweep: { now: now() } });

      await apply(cache, effects);
    },
  };
}

export function memoryCache(): PreviewCache {
  const data = new Map<string, Uint8Array>();
  let saved = new Map<string, Session>();

  return {
    put(key, bytes) {
      data.set(key, bytes);

      return Promise.resolve();
    },
    get: (key) => Promise.resolve(data.get(key)),
    drop(prefix) {
      const stale = data
        .keys()
        .filter((key) => key.startsWith(prefix))
        .toArray();

      for (const key of stale) {
        data.delete(key);
      }

      return Promise.resolve();
    },
    sessions: () => Promise.resolve(new Map(saved)),
    saveSessions(sessions) {
      saved = new Map(sessions);

      return Promise.resolve();
    },
  };
}
