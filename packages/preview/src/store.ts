import { type Effect, type Session, restore } from "../build/index.js";
import type { PreviewCache, PreviewStore } from "./types.ts";

function instance(sessions: ReadonlyMap<string, Session>) {
  return restore({ sessions: Object.fromEntries(sessions) });
}

function puts(effects: ReadonlyArray<Effect>) {
  return effects
    .filter((effect) => typeof effect !== "string" && "put" in effect)
    .map((effect) => effect.put);
}

function drops(effects: ReadonlyArray<Effect>) {
  return effects
    .filter((effect) => typeof effect !== "string" && "drop" in effect)
    .map((effect) => effect.drop.prefix);
}

function saves(effects: ReadonlyArray<Effect>) {
  return effects
    .filter((effect) => typeof effect !== "string" && "save" in effect)
    .map((effect) => effect.save.sessions);
}

function reads(effects: ReadonlyArray<Effect>) {
  return effects
    .filter((effect) => typeof effect !== "string" && "get" in effect)
    .map((effect) => effect.get.key);
}

function isStored(effect: Effect): effect is { stored: { generation: number } } {
  return typeof effect !== "string" && "stored" in effect;
}

function isRefused(effect: Effect): effect is { refused: { reason: string } } {
  return typeof effect !== "string" && "refused" in effect;
}

function outcome(effects: ReadonlyArray<Effect>, value: Uint8Array | undefined) {
  const stored = effects.find(isStored);
  const refused = effects.find(isRefused);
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
    generation: stored?.stored.generation ?? 0,
    reason: refused?.refused.reason ?? "",
    result,
    value,
  };
}

async function apply(cache: PreviewCache, effects: ReadonlyArray<Effect>) {
  const writeEffects = puts(effects);
  const dropEffects = drops(effects);
  const saveEffects = saves(effects);
  const readEffects = reads(effects);

  await Promise.all(writeEffects.map(async ({ key, bytes }) => cache.put(key, bytes)));

  await Promise.all(dropEffects.map(async (prefix) => cache.drop(prefix)));

  await Promise.all(
    saveEffects.map(async (sessions) => cache.saveSessions(new Map(Object.entries(sessions)))),
  );

  const [read] = readEffects;
  const value = read ? await cache.get(read) : undefined;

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
