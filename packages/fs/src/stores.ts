import { openDB, type DBSchema } from "idb";
import { decode, encode, messageOf, type Logger } from "../../foundation/src/index.ts";

import { head, type Store } from "./platform.ts";

interface Database extends DBSchema {
  files: { key: string; value: Uint8Array };
}
const namespace = "topsinoty-workspace-v1";

async function database(): Promise<Store> {
  const connection = await openDB<Database>(namespace, 1, {
    upgrade(target) {
      target.createObjectStore("files");
    },
  });

  return {
    backend: "indexeddb",
    read: (key) => connection.get("files", key),
    async write(key, bytes) {
      await connection.put("files", bytes, key);
    },
    close: () => {
      connection.close();
    },
  };
}

async function privateFolder(): Promise<Store> {
  const root = await navigator.storage.getDirectory();
  const directory = await root.getDirectoryHandle(namespace, { create: true });

  return {
    backend: "opfs",
    close: () => undefined,
    async read(key) {
      try {
        const handle = await directory.getFileHandle(key);
        const file = await handle.getFile();

        return new Uint8Array(await file.arrayBuffer());
      } catch (error) {
        if (error instanceof DOMException && error.name === "NotFoundError") {
          return undefined;
        }

        throw error;
      }
    },
    async write(key, bytes) {
      const handle = await directory.getFileHandle(key, { create: true });
      const stream = await handle.createWritable();

      try {
        await stream.write(new Uint8Array(bytes));
        await stream.close();
      } catch (error) {
        await Promise.allSettled([stream.abort()]);
        throw error;
      }
    },
  };
}

export async function selectStore(logger: Logger): Promise<Store | undefined> {
  let backend: string | undefined;

  try {
    backend = localStorage.getItem(namespace) ?? undefined;
  } catch {
    return undefined;
  }

  if (backend) {
    if (backend === "opfs") {
      return privateFolder();
    }

    if (backend === "indexeddb") {
      return database();
    }

    throw new Error("Unrecognized saved storage.");
  }

  return (await probe(privateFolder, logger)) ?? probe(database, logger);
}

async function probe(open: () => Promise<Store>, logger: Logger): Promise<Store | undefined> {
  let store: Store | undefined;

  try {
    store = await open();
    const existing = await store.read(head);

    if (existing) {
      return store;
    }

    await store.write("probe", encode(namespace));
    const bytes = await store.read("probe");

    if (bytes && decode(bytes) === namespace) {
      return store;
    }
  } catch (error) {
    logger.warn("Storage unavailable", messageOf(error));
  }

  store?.close();

  return undefined;
}

export function rememberStore(store: Store): void {
  localStorage.setItem(namespace, store.backend);
}

export function hasSavedStore(): boolean {
  return Boolean(localStorage.getItem(namespace));
}

export async function writerLock(): Promise<(() => void) | undefined> {
  const ready = Promise.withResolvers<boolean>();
  const held = Promise.withResolvers<undefined>();

  const request = navigator.locks.request(
    namespace,
    {
      ifAvailable: true,
      mode: "exclusive",
    },
    async (lock) => {
      ready.resolve(Boolean(lock));

      if (lock) {
        await held.promise;
      }
    },
  );

  void request.catch((error: unknown) => {
    ready.reject(error);
  });

  if (!(await ready.promise)) {
    return undefined;
  }

  return () => {
    held.resolve(undefined);
  };
}
