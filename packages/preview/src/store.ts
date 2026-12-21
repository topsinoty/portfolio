import type { Effect, Session } from "../build/index.js";
import { restore } from "../build/index.js";
import type { PreviewCache, PreviewStore } from "./types.ts";

function instance(sessions: ReadonlyMap<string, Session>) {
  return restore({ sessions: Object.fromEntries(sessions) });
}

async function apply(cache: PreviewCache, effects: ReadonlyArray<Effect>) {
  let value: Uint8Array | undefined;
  let result: "stored" | "discarded" | "missing" | "refused" = "missing";
  let generation = 0;
  let reason = "";

  for (const effect of effects) {
    if (typeof effect === "string") {
      if (effect === "discarded") {
        result = "discarded";
      }
      continue;
    }
    if ("put" in effect) {
      await cache.put(effect.put.key, effect.put.bytes);
    } else if ("get" in effect) {
      value = await cache.get(effect.get.key);
      result = value ? "stored" : "missing";
    } else if ("drop" in effect) {
      await cache.drop(effect.drop.prefix);
    } else if ("save" in effect) {
      await cache.saveSessions(new Map(Object.entries(effect.save.sessions)));
    } else if ("stored" in effect) {
      result = "stored";
      generation = effect.stored.generation;
    } else if ("refused" in effect) {
      result = "refused";
      reason = effect.refused.reason;
    }
  }

  return { result, generation, reason, value };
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
        ? { type: "stored", generation: answer.generation }
        : { type: "refused", reason: answer.reason || "The preview was not stored" };
    },
    async read(pathname) {
      const current = instance(await cache.sessions());
      const effects: Array<Effect> = current.step({ read: { pathname, now: now() } });
      const answer = await apply(cache, effects);

      return answer.value;
    },
    async discard(session) {
      const current = instance(await cache.sessions());
      const effects: Array<Effect> = current.step({ discard: { session } });
      const answer = await apply(cache, effects);

      return answer.result === "discarded"
        ? { type: "discarded" }
        : { type: "refused", reason: answer.reason || "The preview was not discarded" };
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
