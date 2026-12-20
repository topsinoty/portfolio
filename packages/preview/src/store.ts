import { isFilePath } from "../../foundation/src/index.ts";
import { idleLimit, maximumBytes, parseAddress, type Delivery } from "./protocol.ts";

export interface Session {
  readonly generation: number;
  readonly seen: number;
}
export interface PreviewCache {
  readonly put: (key: string, bytes: Uint8Array) => Promise<void>;
  readonly get: (key: string) => Promise<Uint8Array | undefined>;
  readonly drop: (prefix: string) => Promise<void>;
  readonly sessions: () => Promise<Map<string, Session>>;
  readonly saveSessions: (sessions: ReadonlyMap<string, Session>) => Promise<void>;
}
export type Outcome =
  | { readonly type: "stored"; readonly generation: number }
  | { readonly type: "refused"; readonly reason: string };

export interface PreviewStore {
  readonly deliver: (delivery: Delivery) => Promise<Outcome>;
  readonly read: (pathname: string) => Promise<Uint8Array | undefined>;
  readonly discard: (session: string) => Promise<void>;
  readonly sweep: () => Promise<void>;
}

function prefixOf(session: string) {
  return `/s/${session}/`;
}

function refused(reason: string): Outcome {
  return {
    type: "refused",
    reason,
  };
}

export function createPreviewStore(cache: PreviewCache, now: () => number): PreviewStore {
  async function didExpire(sessions: Map<string, Session>) {
    const stale = sessions
      .entries()
      .filter(([, session]) => now() - session.seen > idleLimit)
      .map(([id]) => id)
      .toArray();

    await Promise.all(stale.map(async (id) => cache.drop(prefixOf(id))));

    for (const id of stale) {
      sessions.delete(id);
    }

    return stale.length > 0;
  }

  return {
    async deliver(delivery) {
      const sessions = await cache.sessions();
      const current = sessions.get(delivery.session);
      const size = delivery.files.reduce((total, [, bytes]) => total + bytes.byteLength, 0);

      if (current && delivery.generation <= current.generation) {
        return refused(`Generation ${String(delivery.generation)} is older than the preview`);
      }

      const bad = delivery.files.find(([path]) => !isFilePath(path));

      if (bad) {
        return refused(`${bad[0]} is not a valid path`);
      }

      if (size > maximumBytes) {
        return refused("The build is larger than 64 MB");
      }

      const base = `${prefixOf(delivery.session)}${String(delivery.generation)}`;

      await Promise.all(delivery.files.map(async ([path, bytes]) => cache.put(base + path, bytes)));

      if (current) {
        await cache.drop(`${prefixOf(delivery.session)}${String(current.generation)}/`);
      }

      sessions.set(delivery.session, {
        generation: delivery.generation,
        seen: now(),
      });

      await didExpire(sessions);
      await cache.saveSessions(sessions);

      return {
        type: "stored",
        generation: delivery.generation,
      };
    },
    async read(pathname) {
      const address = parseAddress(pathname);

      if (!address) {
        return undefined;
      }

      const sessions = await cache.sessions();
      const hasExpired = await didExpire(sessions);
      const session = sessions.get(address.session);

      if (hasExpired) {
        await cache.saveSessions(sessions);
      }

      if (session?.generation !== address.generation) {
        return undefined;
      }

      sessions.set(address.session, {
        generation: session.generation,
        seen: now(),
      });

      await cache.saveSessions(sessions);

      return cache.get(`${prefixOf(address.session)}${String(address.generation)}${address.path}`);
    },
    async discard(session) {
      const sessions = await cache.sessions();

      sessions.delete(session);
      await cache.drop(prefixOf(session));
      await cache.saveSessions(sessions);
    },
    async sweep() {
      const sessions = await cache.sessions();

      if (await didExpire(sessions)) {
        await cache.saveSessions(sessions);
      }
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
